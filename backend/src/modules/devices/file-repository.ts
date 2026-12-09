import { eq, and, desc, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clientFiles } from '../../db/schema/index.js';

export function addClientFile(
  clientId: string,
  fileType: string,
  originalName: string,
  mimeType: string,
  storagePath: string,
  fileSize: number,
  sha256?: string | null,
  metaExtra?: { durationMs?: number; width?: number; height?: number },
): number {
  const result = getDb()
    .insert(clientFiles)
    .values({
      clientId,
      fileType,
      originalName,
      mimeType,
      storagePath,
      fileSize,
      ...(sha256 ? { sha256 } : {}),
      ...(metaExtra?.durationMs ? { durationMs: metaExtra.durationMs } : {}),
      ...(metaExtra?.width ? { width: metaExtra.width } : {}),
      ...(metaExtra?.height ? { height: metaExtra.height } : {}),
    })
    .run();
  return Number(result.lastInsertRowid);
}

export function findFileBySha256(clientId: string, sha256: string | null | undefined, fileType?: string): number | null {
  if (!sha256) return null;
  const conds = [eq(clientFiles.clientId, clientId), eq(clientFiles.sha256, sha256)];
  if (fileType) conds.push(eq(clientFiles.fileType, fileType));
  const row = getDb()
    .select({ id: clientFiles.id })
    .from(clientFiles)
    .where(and(...conds))
    .get();
  return row?.id ?? null;
}

export function addClientFileSafe(
  clientId: string,
  fileType: string,
  originalName: string,
  mimeType: string,
  storagePath: string,
  fileSize: number,
  sha256?: string | null,
  metaExtra?: { durationMs?: number; width?: number; height?: number },
): number {
  try {
    return addClientFile(clientId, fileType, originalName, mimeType, storagePath, fileSize, sha256, metaExtra);
  } catch {
    return addClientFile(clientId, fileType, originalName, mimeType, storagePath, fileSize, null, metaExtra);
  }
}

export function getAppIconFileIds(clientId: string): Record<string, number> {
  const rows = getDb()
    .select({ id: clientFiles.id, name: clientFiles.originalName })
    .from(clientFiles)
    .where(
      and(
        eq(clientFiles.clientId, clientId),
        eq(clientFiles.fileType, 'download'),
        sql`${clientFiles.originalName} GLOB ${'*_icon.png'}`,
      ),
    )
    .orderBy(desc(clientFiles.id))
    .all();
  const icons: Record<string, number> = {};
  for (const row of rows) {
    const pkg = row.name.slice(0, -'_icon.png'.length);
    if (pkg && !(pkg in icons)) icons[pkg] = row.id;
  }
  return icons;
}

export function listClientFileStoragePaths(clientId: string): string[] {
  const rows = getDb()
    .select({ storagePath: clientFiles.storagePath })
    .from(clientFiles)
    .where(eq(clientFiles.clientId, clientId))
    .all();
  return rows.map((r) => r.storagePath);
}

export function deleteClientFile(clientId: string, fileId: number): string | null {
  const d = getDb();
  const row = d
    .select({ storagePath: clientFiles.storagePath })
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.id, fileId)))
    .get();
  if (!row) return null;
  const removed =
    (d
      .delete(clientFiles)
      .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.id, fileId)))
      .run().changes as number) > 0;
  return removed ? row.storagePath : null;
}

export function deleteClientFiles(clientId: string, fileTypes: string[]): string[] {
  const d = getDb();
  const rows = d
    .select({ storagePath: clientFiles.storagePath })
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), inArray(clientFiles.fileType, fileTypes)))
    .all();
  d.delete(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), inArray(clientFiles.fileType, fileTypes)))
    .run();
  return rows.map((r) => r.storagePath);
}

const fileColumns = {
  id: clientFiles.id,
  originalName: clientFiles.originalName,
  mimeType: clientFiles.mimeType,
  fileSize: clientFiles.fileSize,
  createdAt: clientFiles.createdAt,
  fileType: clientFiles.fileType,
  sha256: clientFiles.sha256,
  durationMs: clientFiles.durationMs,
  width: clientFiles.width,
  height: clientFiles.height,
};

export function getClientFiles(clientId: string, fileType: string) {
  return getDb()
    .select(fileColumns)
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.fileType, fileType)))
    .orderBy(desc(clientFiles.createdAt))
    .all();
}

export function getPaginatedClientFiles(clientId: string, fileType: string, limit: number, offset: number) {
  const d = getDb();
  const items = d
    .select(fileColumns)
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.fileType, fileType)))
    .orderBy(desc(clientFiles.createdAt))
    .limit(limit)
    .offset(offset)
    .all();
  const totalRow = d
    .select({ count: sql<number>`count(*)`.as('count') })
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.fileType, fileType)))
    .get();
  return { items, total: (totalRow as { count: number } | null)?.count ?? 0 };
}

const transferColumns = {
  id: clientFiles.id,
  originalName: clientFiles.originalName,
  mimeType: clientFiles.mimeType,
  storagePath: clientFiles.storagePath,
  fileSize: clientFiles.fileSize,
  createdAt: clientFiles.createdAt,
};

export interface ClientFileTransferRow {
  id: number;
  originalName: string;
  mimeType: string | null;
  storagePath: string;
  fileSize: number | null;
  createdAt: Date | null;
}

export function getClientFileRowsForTransfer(clientId: string, fileType: string, limit?: number, offset = 0): ClientFileTransferRow[] {
  const d = getDb();
  const base = d
    .select(transferColumns)
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.fileType, fileType)))
    .orderBy(desc(clientFiles.createdAt));
  const rows = limit != null ? base.limit(limit).offset(offset).all() : base.all();
  return rows as ClientFileTransferRow[];
}
