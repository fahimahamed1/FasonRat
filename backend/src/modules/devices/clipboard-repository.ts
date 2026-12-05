import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clipboardEvents } from '../../db/schema/index.js';

export interface ClipboardInput {
  text: string;
  length: number;
  label?: string | null;
  mimeType?: string | null;
  timestamp: Date;
}

export function lastClipboardText(clientId: string): string | null {
  const row = getDb()
    .select({ text: clipboardEvents.text })
    .from(clipboardEvents)
    .where(eq(clipboardEvents.clientId, clientId))
    .orderBy(sql`${clipboardEvents.id} DESC`)
    .limit(1)
    .get();
  return row?.text ?? null;
}

export function insertClipboardEvent(clientId: string, input: ClipboardInput): void {
  getDb()
    .insert(clipboardEvents)
    .values({
      clientId,
      text: input.text,
      length: input.length,
      ...(input.label != null ? { label: input.label } : {}),
      ...(input.mimeType != null ? { mimeType: input.mimeType } : {}),
      timestamp: input.timestamp,
    })
    .run();
}

export function listClipboardEvents(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(clipboardEvents)
    .where(eq(clipboardEvents.clientId, clientId))
    .orderBy(asc(clipboardEvents.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(clipboardEvents)
    .where(eq(clipboardEvents.clientId, clientId))
    .get();
  return { items: rows.map(formatEvent), total: totalRow?.count ?? 0 };
}

function formatEvent(row: typeof clipboardEvents.$inferSelect): Record<string, unknown> {
  return {
    text: row.text,
    length: row.length,
    label: row.label ?? null,
    mimeType: row.mimeType ?? null,
    timestamp: row.timestamp.toISOString(),
  };
}

export function deleteClipboardEvent(clientId: string, timestamp: Date, text: string | null): number {
  const conditions = [eq(clipboardEvents.clientId, clientId), eq(clipboardEvents.timestamp, timestamp)];
  if (text !== null) conditions.push(eq(clipboardEvents.text, text));
  return getDb()
    .delete(clipboardEvents)
    .where(and(...conditions))
    .run().changes as number;
}

export function clearClipboardEvents(clientId: string): number {
  return getDb().delete(clipboardEvents).where(eq(clipboardEvents.clientId, clientId)).run().changes as number;
}

export function pruneClipboardEvents(olderThan: Date): number {
  return getDb().delete(clipboardEvents).where(lt(clipboardEvents.timestamp, olderThan)).run().changes as number;
}
