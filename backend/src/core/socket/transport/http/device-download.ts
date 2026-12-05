import type { FastifyRequest, FastifyReply } from 'fastify';
import { HttpError } from '../../../../shared/errors/index.js';
import { serveFile } from '../../../../modules/files/files-service.js';

export async function downloadFileForDevice(request: FastifyRequest, reply: FastifyReply) {
  const { clientId, fileId } = request.params as { clientId: string; fileId: string };
  const fid = parseInt(fileId, 10);
  if (!Number.isFinite(fid) || fid <= 0) throw new HttpError(400, 'Invalid fileId');
  if (!request.deviceAuth) throw new HttpError(401, 'Device auth required');
  if (request.deviceAuth.deviceId !== clientId) {
    throw new HttpError(403, 'Device may only fetch its own pushed files');
  }
  return serveFile(request, reply, clientId, fid, 'upload');
}
