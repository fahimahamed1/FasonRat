import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import {
  getConfigForUser,
  updateConfigSetting,
  getDeviceSecret,
  setDeviceSecret,
  regenerateDeviceSecret,
} from './settings-service.js';

export async function getConfigHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = getConfigForUser(user);
  return { success: true, data };
}

export async function setConfigHandler(request: FastifyRequest, _reply: FastifyReply) {
  const { key, value } = (request.body || {}) as { key?: string; value?: string };
  const result = await updateConfigSetting(key ?? '', value ?? '');
  return { success: true, key: result.key, value: result.value };
}

export async function getDeviceSecretHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = getDeviceSecret(user.userId);
  return { success: true, data };
}

export async function setDeviceSecretHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { value } = (request.body || {}) as { value?: unknown };
  const data = setDeviceSecret(user.userId, user.username, value);
  return { success: true, data };
}

export async function regenerateDeviceSecretHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = regenerateDeviceSecret(user.userId, user.username);
  return { success: true, data };
}
