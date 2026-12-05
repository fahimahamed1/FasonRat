import { getConfig } from '../../config/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { addLogBuffered } from '../../shared/audit/index.js';
import { setBotConnectionState, setLastPollAt, resolveBotToken } from './bot-config.js';
import {
  getMe,
  getUpdates,
  sendMessage,
  answerCallbackQuery,
  setMyCommands,
  type TelegramUpdate,
} from './telegram-api.js';
import { handleUpdate } from './bot-router.js';
import { verifySession } from './bot-session.js';
import { listAllLinks } from './telegram-repository.js';
import { desc, eq, inArray } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clients, clientFiles } from '../../db/schema/index.js';

const POLL_TIMEOUT_SECONDS = 25;
const IDLE_INTERVAL_MS = 1000;
const ERROR_BACKOFF_MS = 5000;
const MAX_BACKOFF_MS = 60_000;
const PUSH_INTERVAL_MS = 15_000;

let running = false;
let stopping = false;
let pollAbort: AbortController | null = null;
let pushTimer: NodeJS.Timeout | null = null;
let lastOffset = 0;

export function isBotRunning(): boolean {
  return running;
}

export async function startBot(): Promise<void> {
  if (running) return;
  running = true;
  stopping = false;
  void pollingLoop();
  pushTimer = setInterval(() => void pushLoop(), PUSH_INTERVAL_MS);
  pushTimer.unref();
  log.info('Telegram bot service started');
}

export function stopBot(): void {
  if (!running) return;
  stopping = true;
  if (pollAbort) pollAbort.abort();
  if (pushTimer) {
    clearInterval(pushTimer);
    pushTimer = null;
  }
  running = false;
  setBotConnectionState(false, null, null);
  log.info('Telegram bot service stopped');
}

async function pollingLoop(): Promise<void> {
  let backoff = ERROR_BACKOFF_MS;
  let activeToken: string | null = null;
  let commandsRegistered = false;

  while (!stopping) {
    const config = getConfig();
    const token = resolveBotToken();

    if (!config.telegram.enabled || !token) {
      setBotConnectionState(false, null, activeToken ? null : null);
      activeToken = null;
      commandsRegistered = false;
      await sleep(stopping ? 0 : IDLE_INTERVAL_MS);
      continue;
    }

    try {
      if (token !== activeToken) {
        const me = await getMe(token);
        activeToken = token;
        lastOffset = 0;
        setBotConnectionState(true, null, me.username ? `@${me.username}` : null);
        log.info(`Telegram bot connected as @${me.username ?? me.id}`);
        addLogBuffered('INFO', 'AUTH', `Telegram bot connected as @${me.username ?? me.id}`);
        if (!commandsRegistered) {
          await setMyCommands(token, [
            { command: 'start', description: 'Main menu' },
            { command: 'menu', description: 'Main menu' },
            { command: 'help', description: 'Help' },
            { command: 'logout', description: 'Log out' },
          ]);
          commandsRegistered = true;
        }
      }

      pollAbort = new AbortController();
      const updates = await getUpdates(token, lastOffset, POLL_TIMEOUT_SECONDS);
      pollAbort = null;
      setLastPollAt(Date.now());
      backoff = ERROR_BACKOFF_MS;

      for (const update of updates) {
        lastOffset = Math.max(lastOffset, update.update_id + 1);
        await dispatchUpdate(token, update);
      }
    } catch (err) {
      const message = errMsg(err);
      if (!stopping) {
        setBotConnectionState(false, message, activeToken ? null : null);
        log.warn(`Telegram polling error: ${message}`);
        await sleep(backoff);
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
        if (message.includes('401') || message.toLowerCase().includes('unauthorized')) {
          activeToken = null;
        }
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0) resolve();
    else setTimeout(resolve, ms);
  });
}

async function dispatchUpdate(token: string, update: TelegramUpdate): Promise<void> {
  const callback = update.callback_query;
  const message = update.message;
  const chatId = callback?.message?.chat.id ?? message?.chat.id;
  if (!chatId) return;

  const telegramUsername = callback?.from.username ?? message?.from?.username ?? null;

  try {
    if (callback) {
      await answerCallbackQuery(token, callback.id);
    }
    await handleUpdate(token, {
      chatId: String(chatId),
      messageId: message?.message_id,
      text: message?.text,
      callbackData: callback?.data,
      telegramUsername,
    });
  } catch (err) {
    log.warn(`Telegram update handling failed: ${errMsg(err)}`);
    try {
      await sendMessage(token, String(chatId), '⚠️ Something went wrong. Use /menu to start over.');
    } catch {
    }
  }
}

interface PushCursor {
  onlineIds: Set<string>;
  watermark: number;
  initialized: boolean;
}

const pushCursors = new Map<string, PushCursor>();

async function pushLoop(): Promise<void> {
  const config = getConfig();
  if (!config.telegram.enabled) return;
  const token = resolveBotToken();
  if (!token) return;

  try {
    const links = listAllLinks().filter((link) => link.pushEnabled);
    for (const link of links) {
      if (link.sessionExpiresAt.getTime() <= Date.now()) continue;
      const status = verifySession(link.chatId);
      if (!status.ok) continue;
      await pushForUser(token, link.chatId, link.userId, pushCursors.get(link.chatId));
    }
  } catch (err) {
    log.debug(`telegram push loop: ${errMsg(err)}`);
  }
}

function escapeName(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function initialOnlineIds(userId: string): string[] {
  try {
    return getDb()
      .select({ id: clients.id, online: clients.online })
      .from(clients)
      .where(eq(clients.ownerId, userId))
      .all()
      .filter((row) => row.online)
      .map((row) => row.id);
  } catch {
    return [];
  }
}

async function pushForUser(token: string, chatId: string, userId: string, cursor: PushCursor | undefined): Promise<void> {
  const state: PushCursor = cursor ?? {
    onlineIds: new Set(initialOnlineIds(userId)),
    watermark: Date.now(),
    initialized: false,
  };
  pushCursors.set(chatId, state);

  const devices = getDb()
    .select({ id: clients.id, online: clients.online, deviceModel: clients.deviceModel, deviceBrand: clients.deviceBrand })
    .from(clients)
    .where(eq(clients.ownerId, userId))
    .all();
  const currentIds = new Set<string>();
  for (const device of devices) {
    currentIds.add(device.id);
    const wasOnline = state.onlineIds.has(device.id);
    const name = device.deviceModel || device.deviceBrand || device.id.slice(0, 8);
    if (!wasOnline && device.online) {
      await sendMessage(token, chatId, `🟢 <b>Device online</b>: ${escapeName(name)}`);
    } else if (wasOnline && !device.online) {
      await sendMessage(token, chatId, `🔴 <b>Device offline</b>: ${escapeName(name)}`);
    }
  }
  state.onlineIds = currentIds;

  if (!state.initialized) {
    state.initialized = true;
    state.watermark = Date.now();
    return;
  }

  const deviceIds = devices.map((d) => d.id);
  if (deviceIds.length === 0) return;
  const rows = getDb()
    .select({
      id: clientFiles.id,
      clientId: clientFiles.clientId,
      fileType: clientFiles.fileType,
      originalName: clientFiles.originalName,
      createdAt: clientFiles.createdAt,
    })
    .from(clientFiles)
    .where(inArray(clientFiles.clientId, deviceIds))
    .orderBy(desc(clientFiles.createdAt))
    .limit(10)
    .all();
  const deviceNames = new Map(devices.map((d) => [d.id, d.deviceModel || d.deviceBrand || d.id.slice(0, 8)]));
  for (const row of rows.reverse()) {
    if (row.createdAt && row.createdAt.getTime() > state.watermark) {
      const name = deviceNames.get(row.clientId) ?? row.clientId;
      const label =
        row.fileType === 'photo'
          ? '🖼️ New photo'
          : row.fileType === 'video'
            ? '🎬 New video'
            : row.fileType === 'recording'
              ? '🎙️ New recording'
              : row.fileType === 'download'
                ? '📥 New download'
                : '📤 New upload';
      await sendMessage(token, chatId, `${label} from ${escapeName(name)}: ${escapeName(row.originalName)}`);
      state.watermark = Math.max(state.watermark, row.createdAt.getTime());
    }
  }
}
