import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import { getSubscriptionSettings } from '../subscription/subscription-service.js';
import {
  loginUser,
  registerUser,
  isRegistrationEnabled,
  logoutUser,
  getCurrentUser,
  getUserSessionsList,
  revokeSession as revokeSessionSvc,
  changePassword as changePasswordSvc,
  updateProfile as updateProfileSvc,
} from './auth-service.js';

export async function login(request: FastifyRequest, _reply: FastifyReply) {
  const { username, password } = (request.body || {}) as { username?: string; password?: string };
  const ip = request.ip;
  const data = await loginUser(
    username,
    password,
    ip,
    request.headers as Record<string, string | string[] | undefined>,
  );
  return { success: true, data };
}

export async function register(request: FastifyRequest, _reply: FastifyReply) {
  const { username, email, password } = (request.body || {}) as {
    username?: string;
    email?: string;
    password?: string;
  };
  const ip = request.ip;
  const data = await registerUser(
    username,
    email,
    password,
    ip,
    request.headers as Record<string, string | string[] | undefined>,
  );
  return { success: true, data };
}

export async function registerStatus(_request: FastifyRequest, _reply: FastifyReply) {
  let subscription: { enabled: boolean; trialEnabled: boolean; trialDays: number } | null = null;
  try {
    const settings = getSubscriptionSettings();
    subscription = {
      enabled: settings.enabled,
      trialEnabled: settings.trialEnabled,
      trialDays: settings.trialDays,
    };
  } catch {
    subscription = null;
  }
  return { success: true, data: { enabled: isRegistrationEnabled(), subscription } };
}

export async function logout(request: FastifyRequest, _reply: FastifyReply) {
  const authHeader = request.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
  await logoutUser(token);
  return { success: true };
}

export async function me(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = getCurrentUser(user.userId);
  return { success: true, data };
}

export async function sessions(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = getUserSessionsList(user.userId, user.role, user.sessionToken);
  return { success: true, data };
}

export async function revokeSession(request: FastifyRequest, _reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const user = getRequestUser(request);
  revokeSessionSvc(id, user);
  return { success: true };
}

export async function changePassword(request: FastifyRequest, _reply: FastifyReply) {
  const { currentPassword, newPassword } = (request.body || {}) as { currentPassword?: string; newPassword?: string };
  const user = getRequestUser(request);
  await changePasswordSvc(user.userId, currentPassword, newPassword, user.sessionToken);
  return { success: true, message: 'Password changed' };
}

export async function updateProfile(request: FastifyRequest, _reply: FastifyReply) {
  const { username, email } = (request.body || {}) as { username?: string; email?: string };
  const user = getRequestUser(request);
  updateProfileSvc(user.userId, username, email);
  return { success: true, message: 'Profile updated' };
}
