import { desc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { keystrokes } from '../../db/schema/index.js';

export interface KeystrokeInput {
  packageName: string;
  keyText: string;
  isPassword: boolean;
  eventType: string;
  ts: number;
  inputType?: number | null;
  viewId?: string | null;
}

function toRow(clientId: string, k: KeystrokeInput) {
  return {
    clientId,
    packageName: k.packageName,
    keyText: k.keyText,
    isPassword: k.isPassword,
    eventType: k.eventType,
    ts: k.ts,
    ...(k.inputType != null ? { inputType: k.inputType } : {}),
    ...(k.viewId != null ? { viewId: k.viewId } : {}),
  };
}

export function insertKeystrokes(clientId: string, inputs: KeystrokeInput[]): number {
  if (inputs.length === 0) return 0;
  const result = getDb()
    .insert(keystrokes)
    .values(inputs.map((k) => toRow(clientId, k)))
    .onConflictDoNothing()
    .run();
  return Number(result.changes);
}

export function listKeystrokes(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(keystrokes)
    .where(eq(keystrokes.clientId, clientId))
    .orderBy(desc(keystrokes.ts), desc(keystrokes.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(keystrokes)
    .where(eq(keystrokes.clientId, clientId))
    .get();
  return { items: rows.map(formatKeystroke), total: totalRow?.count ?? 0 };
}

function formatKeystroke(row: typeof keystrokes.$inferSelect): Record<string, unknown> {
  const out: Record<string, unknown> = {
    package: row.packageName,
    keyText: row.keyText,
    isPassword: row.isPassword,
    eventType: row.eventType,
    timestamp: row.ts,
  };
  if (row.inputType != null) out.inputType = row.inputType;
  if (row.viewId != null) out.viewId = row.viewId;
  return out;
}

export function clearKeystrokes(clientId: string): number {
  return getDb().delete(keystrokes).where(eq(keystrokes.clientId, clientId)).run().changes as number;
}

export function pruneKeystrokes(olderThan: Date): number {
  return getDb().delete(keystrokes).where(lt(keystrokes.ts, olderThan.getTime())).run().changes as number;
}
