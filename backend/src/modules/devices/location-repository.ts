import { asc, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { locations } from '../../db/schema/index.js';

export interface LocationInput {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  speed?: number | null;
  provider?: string | null;
  altitude?: number | null;
  bearing?: number | null;
  isMock?: boolean | null;
  fixTime: Date;
}

export function insertLocation(clientId: string, input: LocationInput): void {
  getDb()
    .insert(locations)
    .values({
      clientId,
      latitude: input.latitude,
      longitude: input.longitude,
      ...(input.accuracy != null ? { accuracy: input.accuracy } : {}),
      ...(input.speed != null ? { speed: input.speed } : {}),
      ...(input.provider != null ? { provider: input.provider } : {}),
      ...(input.altitude != null ? { altitude: input.altitude } : {}),
      ...(input.bearing != null ? { bearing: input.bearing } : {}),
      ...(input.isMock === true ? { isMock: true } : {}),
      fixTime: input.fixTime,
    })
    .run();
}

export function listLocations(
  clientId: string,
  limit?: number,
  offset?: number,
): { items: Record<string, unknown>[]; total: number } {
  const d = getDb();
  const rows = d
    .select()
    .from(locations)
    .where(eq(locations.clientId, clientId))
    .orderBy(asc(locations.id))
    .limit(limit ?? -1)
    .offset(offset ?? 0)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)` })
    .from(locations)
    .where(eq(locations.clientId, clientId))
    .get();
  return { items: rows.map(formatLocation), total: totalRow?.count ?? 0 };
}

function formatLocation(row: typeof locations.$inferSelect): Record<string, unknown> {
  const out: Record<string, unknown> = {
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy ?? undefined,
    speed: row.speed ?? undefined,
    provider: row.provider ?? undefined,
    time: row.fixTime.toISOString(),
    altitude: row.altitude ?? undefined,
    bearing: row.bearing ?? undefined,
  };
  if (row.isMock === true) out.isMock = true;
  return out;
}

export function clearLocations(clientId: string): number {
  return getDb().delete(locations).where(eq(locations.clientId, clientId)).run().changes as number;
}

export function pruneLocations(olderThan: Date): number {
  return getDb().delete(locations).where(lt(locations.fixTime, olderThan)).run().changes as number;
}
