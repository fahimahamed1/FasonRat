import { and, asc, eq, lt } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { commands } from '../../db/schema/index.js';

export function createCommand(
  id: string,
  clientId: string,
  type: string,
  action: string,
  params: string,
  status: 'queued' | 'sent' = 'sent',
  envelope?: string,
): void {
  getDb()
    .insert(commands)
    .values({ id, clientId, type, action, params, status, ...(envelope ? { envelope } : {}) })
    .run();
}

export function takeQueuedCommands(clientId: string): Array<{ id: string; type: string; envelope: string | null }> {
  return getDb()
    .select({ id: commands.id, type: commands.type, envelope: commands.envelope })
    .from(commands)
    .where(and(eq(commands.clientId, clientId), eq(commands.status, 'queued')))
    .orderBy(asc(commands.sentAt))
    .all();
}

export function markCommandSent(id: string, clientId: string): boolean {
  return (
    (getDb()
      .update(commands)
      .set({ status: 'sent', sentAt: new Date() })
      .where(and(eq(commands.id, id), eq(commands.clientId, clientId), eq(commands.status, 'queued')))
      .run().changes as number) > 0
  );
}

export function updateCommandStatus(
  id: string,
  clientId: string,
  status: 'delivered' | 'responded' | 'failed',
  summary?: string,
): void {
  const updates: Record<string, unknown> = { status };
  if (status === 'delivered') updates.deliveredAt = new Date();
  if (status === 'responded') {
    updates.respondedAt = new Date();
    if (summary !== undefined) updates.responseSummary = summary;
  }
  if (status === 'failed' && summary !== undefined && summary !== '') updates.responseSummary = summary;
  getDb()
    .update(commands)
    .set(updates)
    .where(and(eq(commands.id, id), eq(commands.clientId, clientId)))
    .run();
}

export function markCommandDeliveredIfSent(id: string, clientId: string): boolean {
  const result = getDb()
    .update(commands)
    .set({ status: 'delivered', deliveredAt: new Date() })
    .where(and(eq(commands.id, id), eq(commands.clientId, clientId), eq(commands.status, 'sent')))
    .run();
  return Number(result.changes) > 0;
}

export function markCommandResponded(commandId: string, clientId: string, summary?: string): boolean {
  const result = getDb()
    .update(commands)
    .set({
      status: 'responded',
      respondedAt: new Date(),
      responseSummary: summary ?? null,
    })
    .where(and(eq(commands.id, commandId), eq(commands.clientId, clientId)))
    .run();
  return Number(result.changes) > 0;
}

export function cleanOldCommands(maxAgeMs: number = 24 * 60 * 60 * 1000): number {
  const cutoff = new Date(Date.now() - maxAgeMs);
  return getDb().delete(commands).where(lt(commands.sentAt, cutoff)).run().changes as number;
}
