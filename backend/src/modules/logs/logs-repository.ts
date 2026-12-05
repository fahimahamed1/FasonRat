import { eq, desc, count, and, sql, lt } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { logs } from '../../db/schema/index.js';

function escapeLikeWildcards(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

export function getLogs(params: {
  type?: string;
  category?: string;
  search?: string;
  limit?: number;
  offset?: number;
}) {
  const d = getDb();
  const limit = Math.min(params.limit || 100, 1000);
  const offset = Math.max(params.offset || 0, 0);
  const conditions = [];
  if (params.type) conditions.push(eq(logs.type, params.type));
  if (params.category) conditions.push(eq(logs.category, params.category));
  if (params.search) {
    const pattern = `%${escapeLikeWildcards(params.search)}%`;
    conditions.push(sql`${logs.message} LIKE ${pattern} ESCAPE '\\'`);
  }
  return d
    .select({
      id: logs.id,
      type: logs.type,
      category: logs.category,
      message: logs.message,
      details: logs.details,
      created_at: logs.createdAt,
    })
    .from(logs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(logs.createdAt))
    .limit(limit)
    .offset(offset)
    .all();
}

export function getLogStats() {
  const d = getDb();
  const now = Date.now();
  const statsRow = d
    .select({
      total: count(),
      today: sql<number>`SUM(CASE WHEN ${logs.createdAt} >= ${startOfDay(now)} THEN 1 ELSE 0 END)`,
      lastHour: sql<number>`SUM(CASE WHEN ${logs.createdAt} >= ${now - 3_600_000} THEN 1 ELSE 0 END)`,
      errors: sql<number>`SUM(CASE WHEN ${logs.type} = 'ERROR' THEN 1 ELSE 0 END)`,
      warnings: sql<number>`SUM(CASE WHEN ${logs.type} = 'WARNING' THEN 1 ELSE 0 END)`,
      connections: sql<number>`SUM(CASE WHEN ${logs.type} = 'CONNECTION' THEN 1 ELSE 0 END)`,
      disconnections: sql<number>`SUM(CASE WHEN ${logs.type} = 'DISCONNECTION' THEN 1 ELSE 0 END)`,
    })
    .from(logs)
    .get();
  const byType = d
    .select({ type: logs.type, count: count() })
    .from(logs)
    .groupBy(logs.type)
    .orderBy(desc(count()))
    .all();
  const byCategory = d
    .select({ category: logs.category, count: count() })
    .from(logs)
    .groupBy(logs.category)
    .orderBy(desc(count()))
    .all();
  return {
    total: statsRow?.total ?? 0,
    today: statsRow?.today ?? 0,
    lastHour: statsRow?.lastHour ?? 0,
    errors: statsRow?.errors ?? 0,
    warnings: statsRow?.warnings ?? 0,
    connections: statsRow?.connections ?? 0,
    disconnections: statsRow?.disconnections ?? 0,
    byType,
    byCategory,
  };
}

function startOfDay(nowMs: number): number {
  const d = new Date(nowMs);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

export function clearLogs(): void {
  getDb().delete(logs).run();
}

export function pruneOldLogs(maxKeep: number = 10000): number {
  const d = getDb();
  const cutoffRow = d
    .select({ createdAt: logs.createdAt })
    .from(logs)
    .orderBy(desc(logs.createdAt))
    .limit(1)
    .offset(maxKeep - 1)
    .all();
  if (cutoffRow.length > 0 && cutoffRow[0].createdAt) {
    const result = d.delete(logs).where(lt(logs.createdAt, cutoffRow[0].createdAt)).run();
    return Number(result.changes);
  }
  return 0;
}
