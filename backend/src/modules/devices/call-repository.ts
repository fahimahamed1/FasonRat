import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { getDb, withTransaction } from '../../db/client.js';
import { callLog } from '../../db/schema/index.js';

export interface CallInput {
  callId: number | null;
  number: string;
  name: string;
  duration: string;
  type: number;
  countryIso?: string | null;
  phoneAccountId?: string | null;
  date: Date;
}

export function replaceCalls(clientId: string, inputs: CallInput[]): void {
  const d = getDb();
  withTransaction(() => {
    d.delete(callLog).where(eq(callLog.clientId, clientId)).run();
    if (inputs.length > 0) {
      d.insert(callLog)
        .values(inputs.map((c) => toRow(clientId, c)))
        .onConflictDoNothing()
        .run();
    }
  });
}

export function upsertCall(clientId: string, input: CallInput): void {
  getDb()
    .insert(callLog)
    .values(toRow(clientId, input))
    .onConflictDoUpdate({
      target: [callLog.clientId, callLog.callId],
      set: {
        number: input.number,
        name: input.name,
        duration: input.duration,
        type: input.type,
        ...(input.countryIso != null ? { countryIso: input.countryIso } : {}),
        ...(input.phoneAccountId != null ? { phoneAccountId: input.phoneAccountId } : {}),
        date: input.date,
      },
    })
    .run();
}

function toRow(clientId: string, c: CallInput) {
  return {
    clientId,
    ...(c.callId != null ? { callId: c.callId } : {}),
    number: c.number,
    name: c.name,
    duration: c.duration,
    type: c.type,
    ...(c.countryIso != null ? { countryIso: c.countryIso } : {}),
    ...(c.phoneAccountId != null ? { phoneAccountId: c.phoneAccountId } : {}),
    date: c.date,
  };
}

export function listCalls(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(callLog)
    .where(eq(callLog.clientId, clientId))
    .orderBy(desc(callLog.date), desc(callLog.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(callLog)
    .where(eq(callLog.clientId, clientId))
    .get();
  return { items: rows.map(formatCall), total: totalRow?.count ?? 0 };
}

function formatCall(row: typeof callLog.$inferSelect): Record<string, unknown> {
  const out: Record<string, unknown> = {
    number: row.number,
    name: row.name,
    duration: row.duration,
    date: row.date.toISOString(),
    type: row.type,
  };
  if (row.callId != null) out.id = row.callId;
  if (row.countryIso != null) out.countryIso = row.countryIso;
  if (row.phoneAccountId != null) out.phoneAccountId = row.phoneAccountId;
  return out;
}

export function deleteCallByDeviceId(clientId: string, callId: number): number {
  return getDb()
    .delete(callLog)
    .where(and(eq(callLog.clientId, clientId), eq(callLog.callId, callId)))
    .run().changes as number;
}

export function clearCalls(clientId: string): number {
  return getDb().delete(callLog).where(eq(callLog.clientId, clientId)).run().changes as number;
}

export function pruneCalls(olderThan: Date): number {
  return getDb().delete(callLog).where(lt(callLog.date, olderThan)).run().changes as number;
}
