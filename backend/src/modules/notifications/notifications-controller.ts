import type { FastifyRequest, FastifyReply } from 'fastify';
import { HttpError } from '../../shared/errors/index.js';
import { getRequestUser } from '../../core/auth/index.js';
import {
  listUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from './notifications-service.js';

export async function listNotifications(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = listUserNotifications(user.userId);
  return { success: true, data };
}

export async function markRead(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { id } = request.params as { id: string };
  const changed = markNotificationRead(user.userId, Number(id));
  if (!changed) throw new HttpError(404, 'Notification not found');
  return { success: true };
}

export async function markAllRead(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const changed = markAllNotificationsRead(user.userId);
  return { success: true, data: { updated: changed } };
}
