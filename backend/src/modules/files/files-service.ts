import fs from 'node:fs';
import { HttpError } from '../../shared/errors/index.js';
import { eq, and } from 'drizzle-orm';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { getDb } from '../../db/client.js';
import { clientFiles, clients } from '../../db/schema/index.js';
import { addLog } from '../../shared/audit/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { parseRangeHeader } from '../../shared/utils/index.js';
import { socketService } from '../../core/socket/socket-service.js';
import { getRequestUser } from '../../core/auth/index.js';
import { statObject, writeBufferObject, removeObjects } from '../../core/storage/index.js';
import { addClientFileSafe, findFileBySha256 } from '../devices/file-repository.js';
import { canAccessDevice as canAccessDeviceSvc } from '../devices/device-service.js';

export { canAccessDeviceSvc as canAccessDevice };

export const FILE_TYPE_MAP: Record<string, string> = {
  photos: 'photo',
  recordings: 'recording',
  downloads: 'download',
  uploads: 'upload',
  videos: 'video',
};

export const VALID_FILE_TYPES = Object.keys(FILE_TYPE_MAP);

export function serveFile(
  request: FastifyRequest,
  reply: FastifyReply,
  clientId: string,
  fileId: number,
  fileType: string,
): FastifyReply {
  const d = getDb();
  const file = d
    .select({
      id: clientFiles.id,
      originalName: clientFiles.originalName,
      mimeType: clientFiles.mimeType,
      fileSize: clientFiles.fileSize,
      storagePath: clientFiles.storagePath,
      sha256: clientFiles.sha256,
    })
    .from(clientFiles)
    .where(and(eq(clientFiles.clientId, clientId), eq(clientFiles.id, fileId), eq(clientFiles.fileType, fileType)))
    .get();
  if (!file) throw new HttpError(404, 'File not found');
  const stat = statObject(file.storagePath);
  if (!stat) throw new HttpError(404, 'File object missing on disk');
  const size = stat.size;
  const contentType = file.mimeType || 'application/octet-stream';
  const safeName = (file.originalName || 'file').replace(/[\x00-\x1f\x7f"\\]/g, '_');
  reply.header('Content-Type', contentType);
  const isInline =
    contentType.startsWith('image/') || contentType.startsWith('video/') || contentType.startsWith('audio/');
  reply.header('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
  reply.header('Accept-Ranges', 'bytes');
  if (file.sha256) {
    reply.header('ETag', `"${file.sha256}"`);
  }
  reply.header('Cache-Control', 'private, max-age=604800, immutable');
  const ifNoneMatch = request.headers['if-none-match'];
  if (ifNoneMatch && file.sha256 && (Array.isArray(ifNoneMatch) ? ifNoneMatch[0] : ifNoneMatch).includes(file.sha256)) {
    reply.code(304).send();
    return reply;
  }
  const rangeHeader = request.headers.range;
  if (rangeHeader) {
    const range = parseRangeHeader(Array.isArray(rangeHeader) ? rangeHeader[0] : rangeHeader, size);
    if (!range) {
      reply.code(416).header('Content-Range', `bytes */${size}`).send();
      return reply;
    }
    reply
      .code(206)
      .header('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
      .header('Content-Length', range.end - range.start + 1);
    return reply.send(fs.createReadStream(file.storagePath, { start: range.start, end: range.end }));
  }
  reply.header('Content-Length', size);
  return reply.send(fs.createReadStream(file.storagePath));
}

export async function pushFile(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<{ success: true; sent: boolean; commandId: string; size: number }> {
  const query = request.query as Record<string, string | undefined>;
  const clientId = query.clientId;
  const dstPath = query.dst;

  const _declaredSize = parseInt(query.size || '0', 10);
  void _declaredSize;
  const user = getRequestUser(request);
  if (!clientId) throw new HttpError(400, 'Missing clientId');
  if (!dstPath) throw new HttpError(400, 'Missing dst (destination path on device)');
  if (!canAccessDeviceSvc(user, clientId)) throw new HttpError(403, 'You do not have access to this device');
  const d = getDb();
  const client = d.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId)).get();
  if (!client) throw new HttpError(404, 'Unknown clientId');
  if (!socketService.isClientConnected(clientId)) throw new HttpError(503, 'Device is offline');

  let fileBuffer: Buffer | null = null;
  let fileName = 'file';
  try {
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        fileBuffer = await part.toBuffer();
        fileName = part.filename || 'file';
        break;
      }
    }
  } catch (err: unknown) {
    throw new HttpError(400, `Failed to parse multipart: ${errMsg(err)}`);
  }
  if (!fileBuffer || fileBuffer.length === 0) throw new HttpError(400, 'No file data received');
  const actualSize = fileBuffer.length;

  let stored: { storagePath: string; sha256: string };
  try {
    stored = writeBufferObject(clientId, fileBuffer);
  } catch (err: unknown) {
    log.error(`Push store failed for ${clientId}: ${errMsg(err)}`);
    throw new HttpError(500, 'Failed to store pushed file');
  }

  let fileId: number;
  const existingUpload = findFileBySha256(clientId, stored.sha256, 'upload');
  if (existingUpload != null) {
    removeObjects([stored.storagePath]);
    fileId = existingUpload;
  } else {
    try {
      fileId = addClientFileSafe(
        clientId,
        'upload',
        fileName,
        'application/octet-stream',
        stored.storagePath,
        actualSize,
        stored.sha256,
      );
    } catch (err: unknown) {
      log.error(`Push row insert failed for ${clientId}: ${errMsg(err)}`);
      removeObjects([stored.storagePath]);
      throw new HttpError(500, 'Failed to record pushed file');
    }
  }

  const fileUrl = `/api/files/device/uploads/${clientId}/${fileId}`;
  const result = socketService.sendEnvelope(
    clientId,
    'files',
    'upload',
    { path: dstPath, name: fileName, size: actualSize, fileUrl },
    undefined,
    { path: dstPath, name: fileName, size: actualSize },
  );

  addLog('DATA', 'PUSH', `Pushed ${fileName} (${actualSize} bytes) to ${clientId}:${dstPath}`);
  log.info(`Push: ${clientId} <- ${fileName} (${actualSize} bytes) -> ${dstPath}`);
  return { success: true, sent: result.sent, commandId: result.commandId, size: actualSize };
}

export async function saveSnapshot(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<{ success: true; fileId: number }> {
  const query = request.query as Record<string, string | undefined>;
  const clientId = query.clientId;
  const user = getRequestUser(request);
  if (!clientId) throw new HttpError(400, 'Missing clientId');
  if (!canAccessDeviceSvc(user, clientId)) throw new HttpError(403, 'You do not have access to this device');
  const d = getDb();
  const client = d.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId)).get();
  if (!client) throw new HttpError(404, 'Unknown clientId');
  let fileBuffer: Buffer | null = null;
  try {
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        fileBuffer = await part.toBuffer();
        break;
      }
    }
  } catch (err: unknown) {
    throw new HttpError(400, `Failed to parse snapshot: ${errMsg(err)}`);
  }
  if (!fileBuffer || fileBuffer.length === 0) throw new HttpError(400, 'No snapshot data received');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `snapshot_${ts}.jpg`;
  let stored: { storagePath: string; sha256: string };
  try {
    stored = writeBufferObject(clientId, fileBuffer);
  } catch (err: unknown) {
    log.error(`Snapshot store failed for ${clientId}: ${errMsg(err)}`);
    throw new HttpError(500, 'Failed to store snapshot');
  }
  try {
    const fileId = addClientFileSafe(
      clientId,
      'photo',
      name,
      'image/jpeg',
      stored.storagePath,
      fileBuffer.length,
      stored.sha256,
    );
    addLog('DATA', 'SNAPSHOT', `Snapshot saved from ${clientId} (${fileBuffer.length} bytes)`);
    return { success: true, fileId };
  } catch (err: unknown) {
    log.error(`Snapshot row insert failed for ${clientId}: ${errMsg(err)}`);
    removeObjects([stored.storagePath]);
    throw new HttpError(500, 'Failed to store snapshot');
  }
}
