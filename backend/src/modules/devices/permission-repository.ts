import { asc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { permissionEvents } from '../../db/schema/index.js';

export interface PermissionEventInput {
  summary: string;
  changes: unknown[];
  timestamp: Date;
}

export function insertPermissionEvent(clientId: string, input: PermissionEventInput): void {
  getDb()
    .insert(permissionEvents)
    .values({
      clientId,
      summary: input.summary,
      changes: JSON.stringify(input.changes),
      timestamp: input.timestamp,
    })
    .run();
}

export function listPermissionEvents(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(permissionEvents)
    .where(eq(permissionEvents.clientId, clientId))
    .orderBy(asc(permissionEvents.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(permissionEvents)
    .where(eq(permissionEvents.clientId, clientId))
    .get();
  return { items: rows.map(formatEvent), total: totalRow?.count ?? 0 };
}

function formatEvent(row: typeof permissionEvents.$inferSelect): Record<string, unknown> {
  let changes: unknown = [];
  try {
    changes = JSON.parse(row.changes);
  } catch {}
  return {
    timestamp: row.timestamp.toISOString(),
    changes,
    summary: row.summary,
  };
}

export function clearPermissionEvents(clientId: string): number {
  return getDb().delete(permissionEvents).where(eq(permissionEvents.clientId, clientId)).run().changes as number;
}

export function prunePermissionEvents(olderThan: Date): number {
  return getDb().delete(permissionEvents).where(lt(permissionEvents.timestamp, olderThan)).run().changes as number;
}
