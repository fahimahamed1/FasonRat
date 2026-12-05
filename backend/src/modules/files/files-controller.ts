import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser, hasPermission } from '../../core/auth/index.js';
import { HttpError } from '../../shared/errors/index.js';
import {
  canAccessDevice,
  serveFile,
  pushFile as pushFileSvc,
  saveSnapshot as saveSnapshotSvc,
  FILE_TYPE_MAP,
  VALID_FILE_TYPES,
} from './files-service.js';

export async function downloadFile(request: FastifyRequest, reply: FastifyReply) {
  const { type, id, fileId } = request.params as { type: string; id: string; fileId: string };
  if (!VALID_FILE_TYPES.includes(type)) {
    throw new HttpError(400, `Invalid file type. Must be one of: ${VALID_FILE_TYPES.join(', ')}`);
  }
  const fid = parseInt(fileId, 10);
  if (!Number.isFinite(fid) || fid <= 0) throw new HttpError(400, 'Invalid fileId');
  const user = getRequestUser(request);
  if (!canAccessDevice(user, id)) {
    throw new HttpError(403, 'Insufficient permissions for this device');
  }
  if (user.role !== 'admin' && !(hasPermission(user, 'files:download') && hasPermission(user, 'device:view'))) {
    throw new HttpError(403, 'Insufficient permissions for this device');
  }
  const dbFileType = FILE_TYPE_MAP[type];
  return serveFile(request, reply, id, fid, dbFileType);
}

export async function pushFile(request: FastifyRequest, reply: FastifyReply) {
  return pushFileSvc(request, reply);
}

export async function snapshot(request: FastifyRequest, reply: FastifyReply) {
  return saveSnapshotSvc(request, reply);
}
