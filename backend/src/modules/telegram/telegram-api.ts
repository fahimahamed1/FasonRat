import { env } from '../../config/env.js';
import { log, errMsg } from '../../shared/logger/index.js';

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
  username?: string;
  first_name?: string;
  title?: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: { id: number; username?: string; first_name?: string };
  chat: TelegramChat;
  date: number;
  text?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: { id: number; username?: string; first_name?: string };
  message?: TelegramMessage;
  chat_instance: string;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface InlineKeyboard {
  inline_keyboard: { text: string; callback_data?: string; url?: string }[][];
}

export class TelegramApiError extends Error {
  readonly code: number;
  readonly retryAfter: number | null;
  constructor(message: string, code: number, retryAfter: number | null = null) {
    super(message);
    this.name = 'TelegramApiError';
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function apiBase(): string {
  return env.telegramApiBase;
}

function tokenUrl(token: string, method: string): string {
  return `${apiBase()}/bot${token}/${method}`;
}

async function call<T>(token: string, method: string, payload?: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(tokenUrl(token, method), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    throw new TelegramApiError(`Network error: ${errMsg(err)}`, 0);
  }
  let body: { ok: boolean; result?: T; description?: string; error_code?: number; parameters?: { retry_after?: number } };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new TelegramApiError(`Invalid response from Telegram API (HTTP ${res.status})`, res.status);
  }
  if (!body.ok) {
    throw new TelegramApiError(
      body.description || `Telegram API error (HTTP ${res.status})`,
      body.error_code ?? res.status,
      body.parameters?.retry_after ?? null,
    );
  }
  return body.result as T;
}

async function callMultipart<T>(
  token: string,
  method: string,
  fields: Record<string, string>,
  fileField: string,
  file: { filename: string; contentType: string; data: Buffer },
): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, v);
  }
  form.append(fileField, new Blob([new Uint8Array(file.data)], { type: file.contentType }), file.filename);
  let res: Response;
  try {
    res = await fetch(tokenUrl(token, method), { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
  } catch (err) {
    throw new TelegramApiError(`Network error: ${errMsg(err)}`, 0);
  }
  let body: { ok: boolean; result?: T; description?: string; error_code?: number };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new TelegramApiError(`Invalid response from Telegram API (HTTP ${res.status})`, res.status);
  }
  if (!body.ok) throw new TelegramApiError(body.description || 'Telegram API error', body.error_code ?? res.status);
  return body.result as T;
}

export async function getMe(token: string): Promise<TelegramUser> {
  return call<TelegramUser>(token, 'getMe');
}

export async function getUpdates(token: string, offset: number, longPollSeconds = 25): Promise<TelegramUpdate[]> {
  let res: Response;
  try {
    res = await fetch(tokenUrl(token, 'getUpdates'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offset,
        timeout: longPollSeconds,
        allowed_updates: ['message', 'callback_query'],
      }),
      signal: AbortSignal.timeout((longPollSeconds + 10) * 1000),
    });
  } catch (err) {
    throw new TelegramApiError(`Network error: ${errMsg(err)}`, 0);
  }
  let body: { ok: boolean; result?: TelegramUpdate[]; description?: string; error_code?: number; parameters?: { retry_after?: number } };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new TelegramApiError(`Invalid response from Telegram API (HTTP ${res.status})`, res.status);
  }
  if (!body.ok) {
    throw new TelegramApiError(
      body.description || 'Telegram API error',
      body.error_code ?? res.status,
      body.parameters?.retry_after ?? null,
    );
  }
  return body.result ?? [];
}

export async function sendMessage(
  token: string,
  chatId: string | number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return call<TelegramMessage>(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...(keyboard ? { reply_markup: keyboard } : {}),
    link_preview_options: { is_disabled: true },
  });
}

export async function editMessageText(
  token: string,
  chatId: string | number,
  messageId: number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<unknown> {
  return call(token, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    ...(keyboard ? { reply_markup: keyboard } : {}),
    link_preview_options: { is_disabled: true },
  });
}

export async function deleteMessage(token: string, chatId: string | number, messageId: number): Promise<void> {
  try {
    await call(token, 'deleteMessage', { chat_id: chatId, message_id: messageId });
  } catch {
  }
}

export async function answerCallbackQuery(token: string, callbackQueryId: string, text?: string): Promise<void> {
  try {
    await call(token, 'answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...(text ? { text, show_alert: false } : {}),
    });
  } catch (err) {
    log.debug(`answerCallbackQuery failed: ${errMsg(err)}`);
  }
}

export async function sendChatAction(token: string, chatId: string | number, action: string): Promise<void> {
  try {
    await call(token, 'sendChatAction', { chat_id: chatId, action });
  } catch {
  }
}

export async function setMyCommands(token: string, commands: { command: string; description: string }[]): Promise<void> {
  try {
    await call(token, 'setMyCommands', { commands });
  } catch (err) {
    log.debug(`setMyCommands failed: ${errMsg(err)}`);
  }
}

type MediaKind = 'photo' | 'video' | 'audio' | 'voice' | 'document' | 'animation';

async function sendMedia(
  token: string,
  chatId: string | number,
  kind: MediaKind,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  const fields: Record<string, string> = { chat_id: String(chatId) };
  if (caption) {
    fields.caption = caption.slice(0, 1024);
    fields.parse_mode = 'HTML';
  }
  if (keyboard) fields.reply_markup = JSON.stringify(keyboard);
  if (kind === 'voice') fields.voice_note ??= '';
  return callMultipart<TelegramMessage>(token, `send${kind.charAt(0).toUpperCase()}${kind.slice(1)}`, fields, kind, file);
}

export function sendPhoto(
  token: string,
  chatId: string | number,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return sendMedia(token, chatId, 'photo', file, caption, keyboard);
}

export function sendVideo(
  token: string,
  chatId: string | number,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return sendMedia(token, chatId, 'video', file, caption, keyboard);
}

export function sendAudio(
  token: string,
  chatId: string | number,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return sendMedia(token, chatId, 'audio', file, caption, keyboard);
}

export function sendVoice(
  token: string,
  chatId: string | number,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return sendMedia(token, chatId, 'voice', file, caption, keyboard);
}

export function sendDocument(
  token: string,
  chatId: string | number,
  file: { filename: string; contentType: string; data: Buffer },
  caption?: string,
  keyboard?: InlineKeyboard,
): Promise<TelegramMessage> {
  return sendMedia(token, chatId, 'document', file, caption, keyboard);
}

export async function sendLocation(
  token: string,
  chatId: string | number,
  latitude: number,
  longitude: number,
  livePeriodSeconds?: number,
): Promise<TelegramMessage> {
  return call<TelegramMessage>(token, 'sendLocation', {
    chat_id: chatId,
    latitude,
    longitude,
    ...(livePeriodSeconds ? { live_period: livePeriodSeconds } : {}),
  });
}

export function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 8) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}
