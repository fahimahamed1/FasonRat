import { HttpError } from '../../shared/errors/index.js';
import type { SessionUser } from '../../shared/types/index.js';
import { getBotStatus, resolveBotToken } from './bot-config.js';
import { unlinkByIdAsUser, unlinkByIdAsAdmin, BOT_SESSION_DAYS } from './bot-session.js';
import { getLinksByUserId, listAllLinks, setLinkPushEnabled, type LinkRow } from './telegram-repository.js';

function publicLink(link: LinkRow): Record<string, unknown> {
  return {
    id: link.id,
    chatId: link.chatId,
    telegramUsername: link.telegramUsername,
    pushEnabled: !!link.pushEnabled,
    linkedAt: link.linkedAt.toISOString(),
    sessionExpiresAt: link.sessionExpiresAt.toISOString(),
  };
}

export function getStatusHandler(): Record<string, unknown> {
  const status = getBotStatus();
  return {
    enabled: status.enabled,
    connected: status.connected,
    botUsername: status.botUsername,
    lastError: status.lastError,
    lastPollAt: status.lastPollAt ? new Date(status.lastPollAt).toISOString() : null,
    linkedUsers: status.linkedUsers,
    tokenSet: Boolean(resolveBotToken()),
    sessionDays: BOT_SESSION_DAYS,
  };
}

export function getTokenHandler(): { token: string } {
  const token = resolveBotToken();
  if (!token) throw new HttpError(404, 'No bot token configured');
  return { token };
}

export function listMyLinksHandler(user: SessionUser): Record<string, unknown> {
  const links = getLinksByUserId(user.userId).map(publicLink);
  return { links };
}

export function listAllLinksHandler(user: SessionUser): Record<string, unknown> {
  if (user.role !== 'admin') throw new HttpError(403, 'Admin only');
  return { links: listAllLinks().map(publicLink) };
}

export function unlinkHandler(user: SessionUser, id: string): { removed: boolean } {
  if (user.role === 'admin') {
    return { removed: unlinkByIdAsAdmin(id, user.username) };
  }
  return { removed: unlinkByIdAsUser(id, user.userId, user.username) };
}

export function setPushHandler(user: SessionUser, enabled: boolean): { ok: boolean } {
  const links = getLinksByUserId(user.userId);
  let updated = false;
  for (const link of links) {
    if (setLinkPushEnabled(link.chatId, enabled)) updated = true;
  }
  if (!updated) throw new HttpError(404, 'No Telegram chats linked to your account yet');
  return { ok: true };
}
