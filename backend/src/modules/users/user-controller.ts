import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import type { Permission } from '../../shared/types/index.js';
import {
  getPermissionsSchema as getPermissionsSchemaSvc,
  getDefaultPermissions as getDefaultPermissionsSvc,
  setDefaultPermissions as setDefaultPermissionsSvc,
  listUsers as listUsersSvc,
  createUser as createUserSvc,
  updateUser as updateUserSvc,
  updatePermissions as updatePermissionsSvc,
  resetPassword as resetPasswordSvc,
  regenerateSecret as regenerateSecretSvc,
  getUserSecret as getUserSecretSvc,
  setUserSecret as setUserSecretSvc,
  deleteUser as deleteUserSvc,
} from './user-service.js';
import type { CreateUserPayload, UpdateUserPayload } from './user-types.js';

export async function getPermissionsSchema(_request: FastifyRequest, _reply: FastifyReply) {
  const data = getPermissionsSchemaSvc();
  return { success: true, data };
}

export async function getDefaultPermissions(_request: FastifyRequest, _reply: FastifyReply) {
  return { success: true, data: { permissions: getDefaultPermissionsSvc() } };
}

export async function setDefaultPermissions(request: FastifyRequest, _reply: FastifyReply) {
  const { permissions } = (request.body || {}) as { permissions?: Permission[] };
  const data = setDefaultPermissionsSvc(permissions ?? []);
  return { success: true, message: 'Default permissions updated', data: { permissions: data } };
}

export async function listUsers(_request: FastifyRequest, _reply: FastifyReply) {
  const data = listUsersSvc();
  return { success: true, data };
}

export async function createUser(request: FastifyRequest, _reply: FastifyReply) {
  const payload = (request.body || {}) as CreateUserPayload;
  const requestingUser = getRequestUser(request);
  const data = await createUserSvc(payload, requestingUser);
  return { success: true, data };
}

export async function updateUser(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const payload = (request.body || {}) as UpdateUserPayload;
  const requestingUser = getRequestUser(request);
  updateUserSvc(id, payload, requestingUser);
  return { success: true, message: 'User updated' };
}

export async function updatePermissions(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const { permissions } = (request.body || {}) as { permissions?: Permission[] };
  const requestingUser = getRequestUser(request);
  const data = updatePermissionsSvc(id, permissions, requestingUser);
  return { success: true, message: 'Permissions updated', data: { permissions: data } };
}

export async function resetPassword(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const { password } = (request.body || {}) as { password?: string };
  const requestingUser = getRequestUser(request);
  await resetPasswordSvc(id, password, requestingUser);
  return { success: true, message: 'Password reset' };
}

export async function regenerateSecret(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const requestingUser = getRequestUser(request);
  const deviceSecret = regenerateSecretSvc(id, requestingUser);
  return { success: true, data: { deviceSecret } };
}

export async function getUserSecret(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const requestingUser = getRequestUser(request);
  const deviceSecret = getUserSecretSvc(id, requestingUser);
  return { success: true, data: { deviceSecret } };
}

export async function setUserSecret(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const { value } = (request.body || {}) as { value?: unknown };
  const requestingUser = getRequestUser(request);
  const deviceSecret = setUserSecretSvc(id, value, requestingUser);
  return { success: true, data: { deviceSecret } };
}

export async function deleteUser(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const requestingUser = getRequestUser(request);
  deleteUserSvc(id, requestingUser);
  return { success: true, message: 'User deleted' };
}
