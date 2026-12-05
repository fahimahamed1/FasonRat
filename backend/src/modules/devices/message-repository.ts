import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { messages } from '../../db/schema/index.js';

export interface MessageInput {
  address: string;
  body: string;
  type: number;
  read: string;
  seen?: string | null;
  threadId?: number | null;
  person?: string | null;
  protocol?: string | null;
  deviceMessageId?: number | null;
  date: Date;
}

export function insertMessage(clientId: string, input: MessageInput): boolean {
  const result = getDb()
    .insert(messages)
    .values({
      clientId,
      address: input.address,
      body: input.body,
      type: input.type,
      read: input.read,
      ...(input.seen != null ? { seen: input.seen } : {}),
      ...(input.threadId != null ? { threadId: input.threadId } : {}),
      ...(input.person != null ? { person: input.person } : {}),
      ...(input.protocol != null ? { protocol: input.protocol } : {}),
      ...(input.deviceMessageId != null ? { deviceMessageId: input.deviceMessageId } : {}),
      date: input.date,
    })
    .onConflictDoNothing()
    .run();
  return Number(result.changes) > 0;
}

export function insertMessages(clientId: string, inputs: MessageInput[]): number {
  if (inputs.length === 0) return 0;
  const values = inputs.map((input) => ({
    clientId,
    address: input.address,
    body: input.body,
    type: input.type,
    read: input.read,
    ...(input.seen != null ? { seen: input.seen } : {}),
    ...(input.threadId != null ? { threadId: input.threadId } : {}),
    ...(input.person != null ? { person: input.person } : {}),
    ...(input.protocol != null ? { protocol: input.protocol } : {}),
    ...(input.deviceMessageId != null ? { deviceMessageId: input.deviceMessageId } : {}),
    date: input.date,
  }));
  const result = getDb().insert(messages).values(values).onConflictDoNothing().run();
  return Number(result.changes);
}

export function listMessages(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(messages)
    .where(eq(messages.clientId, clientId))
    .orderBy(desc(messages.date), desc(messages.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(eq(messages.clientId, clientId))
    .get();
  return { items: rows.map(formatMessage), total: totalRow?.count ?? 0 };
}

function formatMessage(row: typeof messages.$inferSelect): Record<string, unknown> {
  const out: Record<string, unknown> = {
    address: row.address,
    body: row.body,
    date: row.date.toISOString(),
    type: row.type,
    read: row.read ?? '0',
  };
  if (row.deviceMessageId != null) out.id = row.deviceMessageId;
  if (row.threadId != null) out.threadId = row.threadId;
  if (row.person != null) out.person = row.person;
  if (row.seen != null) out.seen = row.seen;
  if (row.protocol != null) out.protocol = row.protocol;
  return out;
}

export function deleteMessagesByThread(clientId: string, threadId: number): number {
  return getDb()
    .delete(messages)
    .where(and(eq(messages.clientId, clientId), eq(messages.threadId, threadId)))
    .run().changes as number;
}

export function deleteMessageByDeviceId(clientId: string, deviceMessageId: number): number {
  return getDb()
    .delete(messages)
    .where(and(eq(messages.clientId, clientId), eq(messages.deviceMessageId, deviceMessageId)))
    .run().changes as number;
}

export function deleteLatestSentMessage(clientId: string, address: string, body: string): boolean {
  const d = getDb();
  const row = d
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.clientId, clientId),
        eq(messages.type, 2),
        eq(messages.address, address),
        eq(messages.body, body),
      ),
    )
    .orderBy(desc(messages.date), desc(messages.id))
    .limit(1)
    .get();
  if (!row) return false;
  return (d.delete(messages).where(eq(messages.id, row.id)).run().changes as number) > 0;
}

export function markThreadRead(clientId: string, threadId: number): number {
  return getDb()
    .update(messages)
    .set({ read: '1', seen: '1' })
    .where(and(eq(messages.clientId, clientId), eq(messages.threadId, threadId)))
    .run().changes as number;
}

export function resolveThreadId(clientId: string, address: string): number | null {
  const rows = getDb()
    .select({ address: messages.address, threadId: messages.threadId })
    .from(messages)
    .where(and(eq(messages.clientId, clientId), sql`${messages.threadId} IS NOT NULL`))
    .orderBy(desc(messages.date))
    .limit(500)
    .all();
  if (rows.length === 0) return null;
  const exact = rows.find((r) => r.address === address);
  if (exact) return exact.threadId;
  const digits = (s: string) => s.replace(/\D/g, '');
  const target = digits(address);
  if (target.length < 7) return null;
  const fuzzy = rows.find((r) => {
    const d = digits(r.address);
    return d.length >= 7 && (d.endsWith(target.slice(-9)) || target.endsWith(d.slice(-9)));
  });
  return fuzzy?.threadId ?? null;
}

export function clearMessages(clientId: string): number {
  return getDb().delete(messages).where(eq(messages.clientId, clientId)).run().changes as number;
}

export function pruneMessages(olderThan: Date): number {
  return getDb().delete(messages).where(lt(messages.date, olderThan)).run().changes as number;
}
