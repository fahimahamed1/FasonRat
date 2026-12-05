import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { getDb, withTransaction } from '../../db/client.js';
import { notifications } from '../../db/schema/index.js';

export interface NotificationInput {
  packageName: string;
  notifKey: string;
  tag: string;
  appName?: string | null;
  title?: string | null;
  content?: string | null;
  postTime?: string | null;
  ongoing?: boolean | null;
  clearable?: boolean | null;
  category?: string | null;
  initial?: boolean | null;
  actions?: unknown[] | null;
  timestamp: Date;
}

function toRow(clientId: string, n: NotificationInput) {
  return {
    clientId,
    packageName: n.packageName,
    notifKey: n.notifKey,
    tag: n.tag,
    ...(n.appName != null ? { appName: n.appName } : {}),
    ...(n.title != null ? { title: n.title } : {}),
    ...(n.content != null ? { content: n.content } : {}),
    ...(n.postTime != null ? { postTime: n.postTime } : {}),
    ...(n.ongoing != null ? { ongoing: n.ongoing } : {}),
    ...(n.clearable != null ? { clearable: n.clearable } : {}),
    ...(n.category != null ? { category: n.category } : {}),
    ...(n.initial != null ? { initial: n.initial } : {}),
    ...(n.actions != null ? { actions: JSON.stringify(n.actions) } : {}),
    timestamp: n.timestamp,
  };
}

export function replaceNotifications(clientId: string, inputs: NotificationInput[]): void {
  const d = getDb();
  withTransaction(() => {
    d.delete(notifications).where(eq(notifications.clientId, clientId)).run();
    if (inputs.length > 0) {
      d.insert(notifications)
        .values(inputs.map((n) => toRow(clientId, n)))
        .onConflictDoNothing()
        .run();
    }
  });
}

export function upsertNotification(clientId: string, input: NotificationInput): void {
  const row = toRow(clientId, input);
  getDb()
    .insert(notifications)
    .values(row)
    .onConflictDoUpdate({
      target: [notifications.clientId, notifications.packageName, notifications.notifKey, notifications.tag],
      set: {
        appName: row.appName ?? null,
        title: row.title ?? null,
        content: row.content ?? null,
        postTime: row.postTime ?? null,
        ongoing: row.ongoing ?? null,
        clearable: row.clearable ?? null,
        category: row.category ?? null,
        initial: row.initial ?? null,
        actions: row.actions ?? null,
        timestamp: row.timestamp,
      },
    })
    .run();
}

export function listNotifications(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(notifications)
    .where(eq(notifications.clientId, clientId))
    .orderBy(asc(notifications.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(eq(notifications.clientId, clientId))
    .get();
  return { items: rows.map(formatNotification), total: totalRow?.count ?? 0 };
}

function formatNotification(row: typeof notifications.$inferSelect): Record<string, unknown> {
  const numericKey = Number(row.notifKey);
  const out: Record<string, unknown> = {
    appName: row.appName ?? undefined,
    title: row.title ?? undefined,
    content: row.content ?? undefined,
    postTime: row.postTime ?? undefined,
    id: row.notifKey !== '' && Number.isFinite(numericKey) ? numericKey : row.notifKey,
    tag: row.tag || undefined,
    packageName: row.packageName || undefined,
    ongoing: row.ongoing ?? undefined,
    clearable: row.clearable ?? undefined,
    category: row.category ?? undefined,
    initial: row.initial ?? undefined,
    timestamp: row.timestamp.toISOString(),
  };
  if (row.actions != null) out.actions = JSON.parse(row.actions);
  return out;
}

export function removeNotification(clientId: string, packageName: string, notifKey: string): number {
  return getDb()
    .delete(notifications)
    .where(
      and(
        eq(notifications.clientId, clientId),
        eq(notifications.packageName, packageName),
        eq(notifications.notifKey, notifKey),
      ),
    )
    .run().changes as number;
}

export function clearNotifications(clientId: string): number {
  return getDb().delete(notifications).where(eq(notifications.clientId, clientId)).run().changes as number;
}

export function pruneNotifications(olderThan: Date): number {
  return getDb().delete(notifications).where(lt(notifications.timestamp, olderThan)).run().changes as number;
}
