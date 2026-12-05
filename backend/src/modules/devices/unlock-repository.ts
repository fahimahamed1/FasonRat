import { asc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { unlockEvents } from '../../db/schema/index.js';

export interface UnlockEventInput {
  action: string;
  outcome: string;
  message: string;
  locked: boolean;
  timestamp: Date;
}

export function insertUnlockEvent(clientId: string, input: UnlockEventInput): void {
  getDb()
    .insert(unlockEvents)
    .values({ clientId, ...input })
    .run();
}

export function listUnlockEvents(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(unlockEvents)
    .where(eq(unlockEvents.clientId, clientId))
    .orderBy(asc(unlockEvents.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(unlockEvents)
    .where(eq(unlockEvents.clientId, clientId))
    .get();
  return { items: rows.map(formatEvent), total: totalRow?.count ?? 0 };
}

function formatEvent(row: typeof unlockEvents.$inferSelect): Record<string, unknown> {
  return {
    timestamp: row.timestamp.toISOString(),
    action: row.action,
    outcome: row.outcome,
    message: row.message,
    locked: row.locked,
  };
}

export function clearUnlockEvents(clientId: string): number {
  return getDb().delete(unlockEvents).where(eq(unlockEvents.clientId, clientId)).run().changes as number;
}

export function pruneUnlockEvents(olderThan: Date): number {
  return getDb().delete(unlockEvents).where(lt(unlockEvents.timestamp, olderThan)).run().changes as number;
}
