import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { buildRecords } from '../../db/schema/index.js';
import { removeApk } from '../../core/storage/index.js';

export interface BuildRecordInput {
  serverUrl: string;
  homePageUrl: string;
  appName: string;
  storagePath: string;
  fileSize: number;
  sha256: string | null;
}

export interface SavedBuildRecord {
  id: number;
  appName: string;
  storagePath: string;
  fileSize: number | null;
  sha256: string | null;
  status: string;
  error: string | null;
}

export function startBuildRecord(userId: string, serverUrl: string, homePageUrl: string, appName: string): number {
  const d = getDb();
  const result = d
    .insert(buildRecords)
    .values({
      userId,
      serverUrl,
      homePageUrl,
      appName,
      status: 'started',
    })
    .run();
  const id = Number(result.lastInsertRowid);
  if (!Number.isFinite(id) || id <= 0) throw new Error('build_records: insert returned no id');
  return id;
}

export function saveBuildRecord(userId: string, buildId: number, data: BuildRecordInput): void {
  const d = getDb();
  const completedAt = new Date();

  const updated = d
    .update(buildRecords)
    .set({
      userId,
      serverUrl: data.serverUrl,
      homePageUrl: data.homePageUrl,
      appName: data.appName,
      status: 'completed',
      storagePath: data.storagePath,
      fileSize: data.fileSize,
      sha256: data.sha256,
      completedAt,
    })
    .where(eq(buildRecords.id, buildId))
    .run();

  if (Number(updated.changes) === 0) {
    d.insert(buildRecords)
      .values({
        id: buildId,
        userId,
        serverUrl: data.serverUrl,
        homePageUrl: data.homePageUrl,
        appName: data.appName,
        status: 'completed',
        storagePath: data.storagePath,
        fileSize: data.fileSize,
        sha256: data.sha256,
        completedAt,
      })
      .onConflictDoUpdate({
        target: buildRecords.id,
        set: {
          userId,
          serverUrl: data.serverUrl,
          homePageUrl: data.homePageUrl,
          appName: data.appName,
          status: 'completed',
          storagePath: data.storagePath,
          fileSize: data.fileSize,
          sha256: data.sha256,
          completedAt,
        },
      })
      .run();
  }
}

export function failBuildRecord(buildId: number, message: string): void {
  const d = getDb();
  d.update(buildRecords)
    .set({
      status: 'failed',
      error: message,
      completedAt: new Date(),
    })
    .where(eq(buildRecords.id, buildId))
    .run();
}

export function getBuildRecord(userId: string): SavedBuildRecord | undefined {
  const d = getDb();
  const row = d
    .select({
      id: buildRecords.id,
      appName: buildRecords.appName,
      storagePath: buildRecords.storagePath,
      fileSize: buildRecords.fileSize,
      sha256: buildRecords.sha256,
      status: buildRecords.status,
      error: buildRecords.error,
    })
    .from(buildRecords)
    .where(and(eq(buildRecords.userId, userId), eq(buildRecords.status, 'completed')))
    .orderBy(desc(buildRecords.id))
    .get();
  if (!row) return undefined;
  return {
    id: row.id,
    appName: row.appName,
    storagePath: row.storagePath ?? '',
    fileSize: row.fileSize,
    sha256: row.sha256,
    status: row.status ?? 'completed',
    error: row.error,
  };
}

export function getLatestBuildRecord(userId: string): SavedBuildRecord | undefined {
  const d = getDb();
  const row = d
    .select({
      id: buildRecords.id,
      appName: buildRecords.appName,
      storagePath: buildRecords.storagePath,
      fileSize: buildRecords.fileSize,
      sha256: buildRecords.sha256,
      status: buildRecords.status,
      error: buildRecords.error,
    })
    .from(buildRecords)
    .where(eq(buildRecords.userId, userId))
    .orderBy(desc(buildRecords.id))
    .get();
  if (!row) return undefined;
  return {
    id: row.id,
    appName: row.appName,
    storagePath: row.storagePath ?? '',
    fileSize: row.fileSize,
    sha256: row.sha256,
    status: row.status ?? 'started',
    error: row.error,
  };
}

export function getBuildUserIds(): string[] {
  const rows = getDb()
    .selectDistinct({ userId: buildRecords.userId })
    .from(buildRecords)
    .where(eq(buildRecords.status, 'completed'))
    .all();
  return rows.map((r) => r.userId).filter((id): id is string => typeof id === 'string' && id.length > 0);
}

export function sweepStaleBuildRecords(): number {
  const d = getDb();
  const result = d
    .update(buildRecords)
    .set({
      status: 'interrupted',
      error: 'Server restarted during build',
      completedAt: new Date(),
    })
    .where(eq(buildRecords.status, 'started'))
    .run();
  return Number(result.changes ?? 0);
}

export function deleteBuildRecords(userId: string): void {
  removeApk(userId);
  getDb().delete(buildRecords).where(eq(buildRecords.userId, userId)).run();
}
