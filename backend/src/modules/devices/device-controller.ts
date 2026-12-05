import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import { HttpError } from '../../shared/errors/index.js';
import { canAccessDevice as canAccessDeviceSvc, requireClient as requireClientSvc } from './device-service.js';
import { socketService } from '../../core/socket/socket-service.js';
import {
  listDevices as listDevicesSvc,
  getDevice as getDeviceSvc,
  getDevicePage as getDevicePageSvc,
  deleteDevice as deleteDeviceSvc,
  sendCommand as sendCommandSvc,
  setGpsInterval as setGpsIntervalSvc,
  clearDevicePage as clearDevicePageSvc,
  assignDevice as assignDeviceSvc,
  unassignDevice as unassignDeviceSvc,
  exportDeviceData as exportDeviceDataSvc,
  deleteDeviceFile as deleteDeviceFileSvc,
  clearDeviceFilesByType as clearDeviceFilesByTypeSvc,
} from './device-service.js';

export async function listDevices(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  return { success: true, data: listDevicesSvc(user) };
}

export async function getDevice(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  return { success: true, data: getDeviceSvc(user, id) };
}

export async function getDevicePage(request: FastifyRequest, _reply: FastifyReply) {
  const { id, page } = request.params as { id: string; page: string };
  const user = getRequestUser(request);
  const query = (request.query as Record<string, unknown>) ?? {};
  return { success: true, data: getDevicePageSvc(user, id, page, query) };
}

export async function deleteDevice(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  deleteDeviceSvc(user, id);
  return { success: true, message: 'Client deleted' };
}

export async function sendCommand(request: FastifyRequest, _reply: FastifyReply) {
  const { id, type, action } = request.params as { id: string; type: string; action: string };
  const params = (request.body || {}) as Record<string, unknown>;
  const user = getRequestUser(request);
  const data = sendCommandSvc(user, id, type, action, params);
  return { success: true, sent: data.sent, queued: data.queued, commandId: data.commandId };
}

export async function clearDevicePage(request: FastifyRequest, _reply: FastifyReply) {
  const { id, page } = request.params as { id: string; page: string };
  const user = getRequestUser(request);
  clearDevicePageSvc(user, id, page);
  return { success: true };
}

export async function setGpsInterval(request: FastifyRequest, _reply: FastifyReply) {
  const { id, interval } = request.params as { id: string; interval: string };
  const user = getRequestUser(request);
  const intervalNum = parseInt(interval, 10);
  const data = setGpsIntervalSvc(user, id, intervalNum);
  return { success: true, interval: data.interval };
}

export async function assignDevice(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const { ownerId } = (request.body || {}) as { ownerId?: string };
  const user = getRequestUser(request);
  assignDeviceSvc(user, id, ownerId ?? '');
  return { success: true, message: 'Device assigned' };
}

export async function unassignDevice(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  unassignDeviceSvc(user, id);
  return { success: true, message: 'Device unassigned' };
}

export async function exportDevice(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  const { stream, filename } = exportDeviceDataSvc(user, id);
  reply.header('Content-Type', 'application/zip');
  reply.header('Content-Disposition', `attachment; filename="${filename}"`);
  return reply.send(stream);
}

export async function deleteFile(request: FastifyRequest, _reply: FastifyReply) {
  const { id, fileId } = request.params as { id: string; fileId: string };
  const user = getRequestUser(request);
  const fid = parseInt(fileId, 10);
  if (!Number.isFinite(fid) || fid <= 0) throw new HttpError(400, 'Invalid fileId');
  deleteDeviceFileSvc(user, id, fid);
  return { success: true };
}

export async function clearFilesByType(request: FastifyRequest, _reply: FastifyReply) {
  const { id, fileType } = request.params as { id: string; fileType: string };
  const user = getRequestUser(request);
  const allowed: string[] = ['photo', 'video', 'recording', 'download', 'upload'];
  if (!allowed.includes(fileType)) {
    throw new HttpError(400, `Invalid fileType. Must be one of: ${allowed.join(', ')}`);
  }
  const count = clearDeviceFilesByTypeSvc(
    user,
    id,
    fileType as 'photo' | 'video' | 'recording' | 'download' | 'upload',
  );
  return { success: true, cleared: count };
}

export async function stopAllStreams(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  if (!canAccessDeviceSvc(user, id)) {
    throw new HttpError(403, 'You do not have access to this device');
  }
  requireClientSvc(id);
  const aborted = socketService.streamRegistry.abortAllForDevice(id);
  return { success: true, aborted };
}
