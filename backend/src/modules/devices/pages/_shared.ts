import type { clients as ClientsTable } from '../../../db/schema/index.js';

export type ClientRow = typeof ClientsTable.$inferSelect;
export type PageQuery = Record<string, unknown> | undefined;
export type PageHandler = (id: string, client: ClientRow, query: PageQuery) => unknown;

export interface Paging {
  limit: number;
  offset: number;
}

export function parsePaging(query: PageQuery, maxLimit = 5000): Paging | null {
  const rawLimit = query?.limit;
  const rawOffset = query?.offset;
  if (rawLimit == null && rawOffset == null) return null;
  const limit = rawLimit != null ? Math.max(0, Math.min(maxLimit, Number(rawLimit) || 0)) : 0;
  const offset = rawOffset != null ? Math.max(0, Number(rawOffset) || 0) : 0;

  if (limit === 0 && offset === 0) return null;
  return { limit, offset };
}

export function pagedResult(list: unknown[], total: number, paging: Paging | null): Record<string, unknown> {
  if (!paging) return { list };
  return {
    list,
    total,
    limit: paging.limit > 0 ? paging.limit : total,
    offset: paging.offset,
    hasMore: paging.offset + list.length < total,
  };
}
