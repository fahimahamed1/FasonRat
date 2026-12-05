import { getConfig, updateConfig } from '../../config/index.js';
import { getDb } from '../../db/client.js';
import { settings } from '../../db/schema/index.js';
import { addLog } from '../../shared/audit/index.js';
import { HttpError } from '../../shared/errors/index.js';
import { getMe, maskToken, TelegramApiError } from './telegram-api.js';
import { decryptToken, encryptToken, isEncryptedToken } from './token-crypto.js';
import { countLinks } from './telegram-repository.js';

export interface BotStatusState {
  enabled: boolean;
  connected: boolean;
  botUsername: string | null;
  lastError: string | null;
  lastPollAt: number | null;
  linkedUsers: number;
}

const status: Omit<BotStatusState, 'enabled' | 'linkedUsers'> = {
  connected: false,
  botUsername: null,
  lastError: null,
  lastPollAt: null,
};

export function getBotStatus(): BotStatusState {
  return {
    enabled: getConfig().telegram.enabled,
    connected: status.connected,
    botUsername: status.botUsername,
    lastError: status.lastError,
    lastPollAt: status.lastPollAt,
    linkedUsers: countLinks(),
  };
}

export function setBotConnectionState(connected: boolean, error: string | null, botUsername: string | null): void {
  status.connected = connected;
  status.lastError = error;
  if (botUsername) status.botUsername = botUsername;
}

export function setLastPollAt(at: number): void {
  status.lastPollAt = at;
}

export function resolveBotToken(): string | null {
  const stored = getConfig().telegram.botToken;
  if (!stored) return null;
  if (isEncryptedToken(stored)) return decryptToken(stored);
  return stored;
}

export function getMaskedToken(): string {
  const token = resolveBotToken();
  return token ? maskToken(token) : '';
}

export function clearBotToken(): { key: string; value: string; botUsername: string } {
  updateConfig('telegram.botToken', '');
  persistRawToken('');
  addLog('AUTH', 'SECURITY', 'Telegram bot token cleared');
  return { key: 'telegram.botToken', value: '', botUsername: '' };
}

export async function setBotToken(plaintext: string): Promise<{ key: string; value: string; botUsername: string }> {
  const token = plaintext.trim();
  if (token === '') return clearBotToken();
  let botUsername: string;
  try {
    const me = await getMe(token);
    if (!me.is_bot) throw new HttpError(400, 'That token belongs to a user account, not a bot');
    botUsername = me.username ? `@${me.username}` : String(me.id);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof TelegramApiError && err.code === 401) {
      throw new HttpError(400, 'Invalid bot token: rejected by Telegram. Check the token and try again.');
    }
    throw new HttpError(502, `Could not reach the Telegram API to validate the token: ${err instanceof Error ? err.message : String(err)}`);
  }
  const encrypted = encryptToken(token);
  updateConfig('telegram.botToken', encrypted);
  persistRawToken(encrypted);
  addLog('AUTH', 'SECURITY', `Telegram bot token set (validated as ${botUsername})`);
  return { key: 'telegram.botToken', value: maskToken(token), botUsername };
}

function persistRawToken(value: string): void {
  getDb()
    .insert(settings)
    .values({ key: 'telegram.botToken', value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
}
