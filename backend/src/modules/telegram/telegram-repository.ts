import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { telegramLinks } from '../../db/schema/index.js';

type LinkRow = typeof telegramLinks.$inferSelect;

export type { LinkRow };

export function getLinkByChatId(chatId: string): LinkRow | undefined {
  return getDb().select().from(telegramLinks).where(eq(telegramLinks.chatId, chatId)).get();
}

export function getLinksByUserId(userId: string): LinkRow[] {
  return getDb()
    .select()
    .from(telegramLinks)
    .where(eq(telegramLinks.userId, userId))
    .orderBy(desc(telegramLinks.linkedAt))
    .all();
}

export function listAllLinks(): LinkRow[] {
  return getDb().select().from(telegramLinks).orderBy(desc(telegramLinks.linkedAt)).all();
}

export function countLinks(): number {
  const row = getDb().select({ n: sql<number>`count(*)` }).from(telegramLinks).get();
  return row?.n ?? 0;
}

export function upsertLink(userId: string, chatId: string, username: string | null, sessionExpiresAt: Date): LinkRow {
  const existing = getLinkByChatId(chatId);
  if (existing) {
    getDb()
      .update(telegramLinks)
      .set({
        userId,
        telegramUsername: username,
        sessionExpiresAt,
        linkedAt: existing.userId === userId ? existing.linkedAt : new Date(),
        lastActiveAt: new Date(),
      })
      .where(eq(telegramLinks.id, existing.id))
      .run();
    return getLinkByChatId(chatId)!;
  }
  const id = randomUUID();
  getDb()
    .insert(telegramLinks)
    .values({
      id,
      userId,
      chatId,
      telegramUsername: username,
      pushEnabled: false,
      linkedAt: new Date(),
      lastActiveAt: new Date(),
      sessionExpiresAt,
    })
    .run();
  return getLinkByChatId(chatId)!;
}

export function deleteLinkByChatId(chatId: string): boolean {
  const result = getDb().delete(telegramLinks).where(eq(telegramLinks.chatId, chatId)).run();
  return Number(result.changes) > 0;
}

export function deleteLinkById(id: string, userId?: string): boolean {
  const where = userId ? and(eq(telegramLinks.id, id), eq(telegramLinks.userId, userId)) : eq(telegramLinks.id, id);
  const result = getDb().delete(telegramLinks).where(where).run();
  return Number(result.changes) > 0;
}

export function touchLink(chatId: string): void {
  getDb().update(telegramLinks).set({ lastActiveAt: new Date() }).where(eq(telegramLinks.chatId, chatId)).run();
}

export function setLinkPushEnabled(chatId: string, enabled: boolean): boolean {
  const result = getDb()
    .update(telegramLinks)
    .set({ pushEnabled: enabled })
    .where(eq(telegramLinks.chatId, chatId))
    .run();
  return Number(result.changes) > 0;
}
