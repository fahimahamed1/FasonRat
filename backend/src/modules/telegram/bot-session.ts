import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { user } from '../../db/schema/index.js';
import { resolvePermissions, type SessionUser, type UserRole } from '../../shared/types/index.js';
import { rateLimitOk } from '../../shared/rate-limit/index.js';
import { addLog } from '../../shared/audit/index.js';
import { HttpError } from '../../shared/errors/index.js';
import { verifyCredentials } from '../auth/auth-service.js';
import { deleteLinkByChatId, deleteLinkById, getLinkByChatId, touchLink, upsertLink, type LinkRow } from './telegram-repository.js';

export const BOT_SESSION_DAYS = 30;
const LOGIN_ATTEMPTS_MAX = 10;
const LOGIN_ATTEMPTS_WINDOW_MS = 5 * 60 * 1000;

type UserRow = typeof user.$inferSelect;

export function getUserById(id: string): UserRow | undefined {
  return getDb().select().from(user).where(eq(user.id, id)).get();
}

export function buildSessionUser(row: UserRow): SessionUser {
  return {
    userId: row.id,
    username: row.username,
    email: row.email,
    role: row.role as UserRole,
    permissions: resolvePermissions(row.role as UserRole, row.permissions),
    sessionId: '',
    sessionToken: '',
  };
}

export function hasBotAccess(row: UserRow): boolean {
  if (row.role === 'admin') return true;
  return buildSessionUser(row).permissions.includes('telegram:use');
}

export interface BotSession {
  link: LinkRow;
  sessionUser: SessionUser;
}

export type SessionStatus =
  | { ok: true; session: BotSession }
  | { ok: false; reason: 'no_link' | 'expired' | 'banned' | 'gone' | 'no_access' };

export function verifySession(chatId: string): SessionStatus {
  const link = getLinkByChatId(chatId);
  if (!link) return { ok: false, reason: 'no_link' };
  if (link.sessionExpiresAt.getTime() <= Date.now()) return { ok: false, reason: 'expired' };
  const row = getUserById(link.userId);
  if (!row) return { ok: false, reason: 'gone' };
  if (row.banned) return { ok: false, reason: 'banned' };
  if (!hasBotAccess(row)) return { ok: false, reason: 'no_access' };
  touchLink(chatId);
  return { ok: true, session: { link, sessionUser: buildSessionUser(row) } };
}

export async function loginWithCredentials(
  identifier: string,
  password: string,
  chatId: string,
  telegramUsername: string | null,
): Promise<SessionUser> {
  if (!rateLimitOk(`tg-login:${chatId}`, LOGIN_ATTEMPTS_MAX, LOGIN_ATTEMPTS_WINDOW_MS)) {
    throw new HttpError(429, 'Too many login attempts. Wait five minutes and try again.');
  }
  const row = await verifyCredentials(identifier, password, `telegram:${chatId}`);
  if (!hasBotAccess(row)) {
    throw new HttpError(403, 'Your account does not have access to the Telegram bot.');
  }
  const sessionExpiresAt = new Date(Date.now() + BOT_SESSION_DAYS * 24 * 60 * 60 * 1000);
  upsertLink(row.id, chatId, telegramUsername, sessionExpiresAt);
  addLog('AUTH', 'SECURITY', `Telegram chat ${chatId} logged in as user ${row.username}`);
  return buildSessionUser(row);
}

export function unlinkChat(chatId: string): boolean {
  const deleted = deleteLinkByChatId(chatId);
  if (deleted) addLog('AUTH', 'SECURITY', `Telegram chat ${chatId} logged out / unlinked`);
  return deleted;
}

export function unlinkByIdAsUser(id: string, userId: string, username: string): boolean {
  const deleted = deleteLinkById(id, userId);
  if (deleted) addLog('AUTH', 'SECURITY', `User ${username} removed a Telegram link from the panel`);
  return deleted;
}

export function unlinkByIdAsAdmin(id: string, adminUsername: string): boolean {
  const deleted = deleteLinkById(id);
  if (deleted) addLog('AUTH', 'SECURITY', `Admin ${adminUsername} removed a Telegram link`);
  return deleted;
}
