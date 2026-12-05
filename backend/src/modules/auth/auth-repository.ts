import { eq, and, desc, lt, gt, count, ne, max } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { session, loginAttempts } from '../../db/schema/index.js';
import type * as schema from '../../db/schema/index.js';

export type Session = typeof schema.session.$inferSelect;

export function cleanExpiredSessions(): number {
  const d = getDb();
  const now = new Date();
  const result = d.delete(session).where(lt(session.expiresAt, now)).run();
  return Number(result.changes);
}

export function getUserSessions(userId: string): Array<Session> {
  const d = getDb();
  const now = new Date();
  return d
    .select()
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, now)))
    .orderBy(desc(session.createdAt))
    .all();
}

export function getSessionByToken(token: string): Session | null {
  const d = getDb();
  const row = d.select().from(session).where(eq(session.token, token)).get();
  if (!row) return null;

  const rawExpiresAt = row.expiresAt as unknown;
  const expiresAt = rawExpiresAt instanceof Date ? rawExpiresAt : new Date(rawExpiresAt as number | string);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt < new Date()) {
    d.delete(session).where(eq(session.id, row.id)).run();
    return null;
  }
  return { ...row, expiresAt };
}

export function deleteSessionById(sessionId: string): boolean {
  const d = getDb();
  const result = d.delete(session).where(eq(session.id, sessionId)).run();
  return Number(result.changes) > 0;
}

export function deleteOtherSessions(userId: string, keepToken: string): number {
  const d = getDb();
  const result = d
    .delete(session)
    .where(and(eq(session.userId, userId), ne(session.token, keepToken)))
    .run();
  return Number(result.changes);
}

export function deleteSessionsByUserId(userId: string): number {
  const d = getDb();
  const result = d.delete(session).where(eq(session.userId, userId)).run();
  return Number(result.changes);
}

export function checkLoginAttempts(ip: string, maxAttempts: number, windowMs: number, identifier?: string): boolean {
  const d = getDb();
  const cutoff = new Date(Date.now() - windowMs);
  const id = identifier || ip;
  const result = d
    .select({ count: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.identifier, id), gt(loginAttempts.attemptedAt, cutoff)))
    .get();
  return (result?.count ?? 0) >= maxAttempts;
}

export function loginLockoutRemainingMs(ip: string, windowMs: number, identifier?: string): number {
  const d = getDb();
  const cutoff = new Date(Date.now() - windowMs);
  const id = identifier || ip;
  const result = d
    .select({ latest: max(loginAttempts.attemptedAt) })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.identifier, id), gt(loginAttempts.attemptedAt, cutoff)))
    .get();
  if (!result?.latest) return 0;
  const elapsed = Date.now() - new Date(result.latest).getTime();
  return Math.max(0, windowMs - elapsed);
}

export function recordLoginAttempt(ip: string, identifier?: string): void {
  const d = getDb();
  const id = identifier || ip;
  d.insert(loginAttempts).values({ ip, identifier: id }).run();
}

export function cleanLoginAttempts(olderThanMs: number): number {
  const d = getDb();
  const cutoff = new Date(Date.now() - olderThanMs);
  const result = d.delete(loginAttempts).where(lt(loginAttempts.attemptedAt, cutoff)).run();
  return Number(result.changes);
}
