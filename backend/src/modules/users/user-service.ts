import crypto from 'node:crypto';
import { HttpError } from '../../shared/errors/index.js';
import { eq, and, sql, ne } from 'drizzle-orm';
import { hashPasswordScrypt } from '../../shared/utils/index.js';
import { getDb, withTransaction } from '../../db/client.js';
import { user as userTable, account as accountTable, session as sessionTable, settings } from '../../db/schema/index.js';
import {
  ALL_PERMISSIONS,
  DEFAULT_USER_PERMISSIONS,
  PERMISSION_GROUPS,
  resolvePermissions,
} from '../../shared/types/index.js';
import type { UserRole, Permission, SessionUser } from '../../shared/types/index.js';
import {
  validateUsername,
  validatePasswordStrength,
  validateEmail,
  validateDeviceSecret,
} from '../../shared/utils/index.js';
import { addLog } from '../../shared/audit/index.js';
import { errMsg } from '../../shared/logger/index.js';
import { socketService } from '../../core/socket/socket-service.js';
import { getUserSubscriptionSummary } from '../subscription/subscription-service.js';
import {
  getUserById,
  getAllUsers,
  updateUser as updateUserRepo,
  updateUserPassword,
  deleteUser as deleteUserRepo,
  getAdminCount,
  setUserDeviceSecret,
} from './user-repository.js';
import type { CreateUserPayload, UpdateUserPayload, UserPublicData } from './user-types.js';

export interface PermissionsSchema {
  permissions: Permission[];
  groups: typeof PERMISSION_GROUPS;
  defaults: Permission[];
}

const DEFAULT_PERMISSIONS_KEY = 'users.defaultPermissions';

export function getDefaultPermissions(): Permission[] {
  try {
    const row = getDb()
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, DEFAULT_PERMISSIONS_KEY))
      .get();
    if (!row) return [...DEFAULT_USER_PERMISSIONS];
    const parsed: unknown = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [...DEFAULT_USER_PERMISSIONS];
    const valid = parsed.filter((p: string) => ALL_PERMISSIONS.includes(p as Permission)) as Permission[];
    return Array.from(new Set(valid));
  } catch {
    return [...DEFAULT_USER_PERMISSIONS];
  }
}

export function setDefaultPermissions(permissions: Permission[]): Permission[] {
  if (!Array.isArray(permissions)) {
    throw new HttpError(400, 'Permissions must be an array');
  }
  const valid = Array.from(new Set(permissions.filter((p) => ALL_PERMISSIONS.includes(p)))) as Permission[];
  const value = JSON.stringify(valid);
  getDb()
    .insert(settings)
    .values({ key: DEFAULT_PERMISSIONS_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
  addLog('ADMIN', 'PERMISSIONS', 'Default user permissions updated', JSON.stringify({ permissions: valid }));
  return valid;
}

export function getPermissionsSchema(): PermissionsSchema {
  return {
    permissions: ALL_PERMISSIONS,
    groups: PERMISSION_GROUPS,
    defaults: getDefaultPermissions(),
  };
}

export function listUsers(): UserPublicData[] {
  return getAllUsers().map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role as UserRole,
    permissions: resolvePermissions(u.role as UserRole, u.permissions),
    isDefault: u.isDefault,
    createdAt: u.createdAt,
    lastLogin: u.lastLogin,
    banned: u.banned,
    deviceSecret: u.deviceSecret ? '***' : null,
    validUntil: u.validUntil ?? null,
    subscription: u.role === 'admin' ? null : getUserSubscriptionSummary(u.id),
  }));
}

export async function createUser(
  payload: CreateUserPayload,
  requestingUser: SessionUser,
): Promise<{ id: string; username: string; email: string; role: UserRole; deviceSecret: string; validUntil: Date | null }> {
  const { username, email, password, role, permissions: reqPermissions, validityDays } = payload;
  if (!username || !email || !password) {
    throw new HttpError(400, 'Username, email, and password are required');
  }
  const usernameValidation = validateUsername(username);
  if (!usernameValidation.valid) {
    throw new HttpError(400, usernameValidation.message ?? 'Invalid username');
  }
  const emailValidation = validateEmail(email);
  if (!emailValidation.valid) {
    throw new HttpError(400, emailValidation.message ?? 'Invalid email');
  }
  const passwordValidation = validatePasswordStrength(password);
  if (!passwordValidation.valid) {
    throw new HttpError(400, passwordValidation.message ?? 'Invalid password');
  }
  const d = getDb();
  const existingUsername = d
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(sql`LOWER(${userTable.username})`, username.toLowerCase()))
    .get();
  if (existingUsername) {
    throw new HttpError(409, 'Username already exists');
  }
  const existingEmail = d
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(sql`LOWER(${userTable.email})`, email.toLowerCase()))
    .get();
  if (existingEmail) {
    throw new HttpError(409, 'Email already exists');
  }
  const userRole: UserRole = role === 'admin' && requestingUser.role === 'admin' ? 'admin' : 'user';
  let userPermissions: Permission[] | undefined;
  if (userRole === 'user' && reqPermissions) {
    if (!Array.isArray(reqPermissions)) {
      throw new HttpError(400, 'Permissions must be an array');
    }
    if (requestingUser.role !== 'admin') {
      const requesterPerms = new Set(requestingUser.permissions);
      const disallowed = reqPermissions.filter((p: string) => !requesterPerms.has(p as Permission));
      if (disallowed.length > 0) {
        throw new HttpError(403, `You cannot grant permissions you don't have: ${disallowed.join(', ')}`);
      }
    }
    userPermissions = Array.from(
      new Set(reqPermissions.filter((p: string) => ALL_PERMISSIONS.includes(p as Permission))),
    );
  }
  const userId = crypto.randomUUID();
  const passwordHash = await hashPasswordScrypt(password);
  const perms =
    userRole === 'admin'
      ? JSON.stringify(ALL_PERMISSIONS)
      : JSON.stringify(userPermissions || getDefaultPermissions());
  const deviceSecret = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  const validUntil =
    validityDays !== undefined && Number.isInteger(validityDays) && validityDays >= 1
      ? new Date(now.getTime() + validityDays * 86_400_000)
      : null;
  try {
    withTransaction(() => {
      d.insert(userTable)
        .values({
          id: userId,
          email: email.toLowerCase(),
          emailVerified: false,
          name: username.toLowerCase(),
          username: username.toLowerCase(),
          role: userRole,
          permissions: perms,
          isDefault: 0,
          deviceSecret,
          validUntil,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      d.insert(accountTable)
        .values({
          id: crypto.randomUUID(),
          providerId: 'credential',
          accountId: userId,
          userId,
          password: passwordHash,
        })
        .run();
    });
  } catch (err: unknown) {
    throw new HttpError(500, `Failed to create user: ${errMsg(err)}`);
  }
  addLog('ADMIN', 'USER', `User ${username} created by admin`, JSON.stringify({ role: userRole }));
  return {
    id: userId,
    username: username.toLowerCase(),
    email: email.toLowerCase(),
    role: userRole,
    deviceSecret,
    validUntil,
  };
}

export function updateUser(id: string, payload: UpdateUserPayload, requestingUser: SessionUser): void {
  const { username, email, role, permissions: reqPermissions, validityDays } = payload;
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.isDefault === 1) {
    throw new HttpError(403, 'Cannot edit the default admin account');
  }
  if (existingUser.role === 'admin' && requestingUser.role !== 'admin') {
    throw new HttpError(403, 'Only admins can modify admin accounts');
  }
  if (id === requestingUser.userId && reqPermissions !== undefined) {
    throw new HttpError(403, 'Cannot modify your own permissions');
  }
  const updates: { username?: string; email?: string; role?: UserRole; permissions?: string; validUntil?: Date | null } = {};
  if (username !== undefined) {
    const validation = validateUsername(username);
    if (!validation.valid) {
      throw new HttpError(400, validation.message ?? 'Invalid username');
    }
    const d = getDb();
    const existing = d
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(eq(sql`LOWER(${userTable.username})`, username.toLowerCase()), ne(userTable.id, id)))
      .get();
    if (existing) {
      throw new HttpError(409, 'Username already taken');
    }
    updates.username = username.toLowerCase();
  }
  if (email !== undefined) {
    const validation = validateEmail(email);
    if (!validation.valid) {
      throw new HttpError(400, validation.message ?? 'Invalid email');
    }
    const d = getDb();
    const existing = d
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(eq(sql`LOWER(${userTable.email})`, email.toLowerCase()), ne(userTable.id, id)))
      .get();
    if (existing) {
      throw new HttpError(409, 'Email already taken');
    }
    updates.email = email.toLowerCase();
  }
  if (role !== undefined) {
    if (!['admin', 'user'].includes(role)) {
      throw new HttpError(400, 'Invalid role. Must be admin or user');
    }
    if (role === 'admin' && requestingUser.role !== 'admin') {
      throw new HttpError(403, 'Only admins can promote users to admin role');
    }
    if (existingUser.role === 'admin' && role === 'user') {
      if (requestingUser.role !== 'admin') {
        throw new HttpError(403, 'Only admins can demote admin users');
      }
      const adminCount = getAdminCount();
      if (adminCount <= 1) {
        throw new HttpError(400, 'Cannot demote the last admin');
      }
    }
    updates.role = role;
    if (role === 'admin') {
      updates.permissions = JSON.stringify(ALL_PERMISSIONS);
    } else if (role === 'user' && !reqPermissions) {
      updates.permissions = JSON.stringify(getDefaultPermissions());
    }
  }
  if (
    reqPermissions !== undefined &&
    (updates.role === 'user' || (existingUser.role === 'user' && updates.role === undefined))
  ) {
    if (!Array.isArray(reqPermissions)) {
      throw new HttpError(400, 'Permissions must be an array');
    }
    if (requestingUser.role !== 'admin') {
      const requesterPerms = new Set(requestingUser.permissions);
      const disallowed = reqPermissions.filter((p: string) => !requesterPerms.has(p as Permission));
      if (disallowed.length > 0) {
        throw new HttpError(403, `You cannot grant permissions you don't have: ${disallowed.join(', ')}`);
      }
    }
    const validPerms = Array.from(
      new Set(reqPermissions.filter((p: string) => ALL_PERMISSIONS.includes(p as Permission))),
    );
    updates.permissions = JSON.stringify(validPerms);
  }
  if (validityDays !== undefined) {
    updates.validUntil =
      validityDays === null
        ? null
        : new Date(Date.now() + validityDays * 86_400_000);
  }
  if (Object.keys(updates).length === 0) {
    throw new HttpError(400, 'No fields to update');
  }
  updateUserRepo(id, updates);
  addLog('ADMIN', 'USER', `User ${existingUser.username} updated by admin`, JSON.stringify(updates));
}

export function updatePermissions(
  id: string,
  reqPermissions: Permission[] | undefined,
  requestingUser: SessionUser,
): Permission[] {
  if (!Array.isArray(reqPermissions)) {
    throw new HttpError(400, 'Permissions must be an array');
  }
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.role === 'admin') {
    throw new HttpError(400, 'Admin permissions cannot be customized. Admins always have all permissions.');
  }
  if (requestingUser.role !== 'admin') {
    const requesterPerms = new Set(requestingUser.permissions);
    const disallowed = reqPermissions.filter((p: string) => !requesterPerms.has(p as Permission));
    if (disallowed.length > 0) {
      throw new HttpError(403, `You cannot grant permissions you don't have: ${disallowed.join(', ')}`);
    }
  }
  const validPerms = reqPermissions.filter((p: string) => ALL_PERMISSIONS.includes(p as Permission)) as Permission[];
  updateUserRepo(id, { permissions: JSON.stringify(validPerms) });
  addLog(
    'ADMIN',
    'PERMISSIONS',
    `Permissions updated for user ${existingUser.username}`,
    JSON.stringify({ permissions: validPerms }),
  );
  return validPerms;
}

export async function resetPassword(
  id: string,
  password: string | undefined,
  requestingUser: SessionUser,
): Promise<void> {
  if (!password) {
    throw new HttpError(400, 'Password is required');
  }
  const passwordValidation = validatePasswordStrength(password);
  if (!passwordValidation.valid) {
    throw new HttpError(400, passwordValidation.message ?? 'Invalid password');
  }
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.isDefault === 1) {
    throw new HttpError(403, 'Cannot reset password of the default admin account');
  }
  if (existingUser.role === 'admin' && requestingUser.role !== 'admin') {
    throw new HttpError(403, 'Only admins can modify admin accounts');
  }
  const hash = await hashPasswordScrypt(password);
  updateUserPassword(id, hash);
  getDb().delete(sessionTable).where(eq(sessionTable.userId, id)).run();
  addLog('ADMIN', 'USER', `Password reset for user ${existingUser.username} by admin`);
}

export function regenerateSecret(id: string, requestingUser: SessionUser): string {
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.isDefault === 1) {
    throw new HttpError(403, 'Cannot regenerate secret for the default admin account');
  }
  if (existingUser.role === 'admin' && requestingUser.role !== 'admin') {
    throw new HttpError(403, 'Only admins can modify admin accounts');
  }
  const newSecret = crypto.randomBytes(24).toString('base64url');
  setUserDeviceSecret(id, newSecret);
  getDb().delete(sessionTable).where(eq(sessionTable.userId, id)).run();
  addLog('ADMIN', 'DEVICE', `Device secret regenerated for user ${existingUser.username}`);
  return newSecret;
}

export function getUserSecret(id: string, requestingUser: SessionUser): string | null {
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.role === 'admin' && requestingUser.role !== 'admin') {
    throw new HttpError(403, 'Only admins can view admin secrets');
  }
  return existingUser.deviceSecret || null;
}

export function setUserSecret(id: string, value: unknown, requestingUser: SessionUser): string {
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.isDefault === 1) {
    throw new HttpError(403, 'Cannot set secret for the default admin account');
  }
  if (existingUser.role === 'admin' && requestingUser.role !== 'admin') {
    throw new HttpError(403, 'Only admins can modify admin accounts');
  }
  const validation = validateDeviceSecret(value);
  if (!validation.ok) {
    throw new HttpError(400, validation.error);
  }
  const secretValue = validation.value;
  setUserDeviceSecret(id, secretValue);
  getDb().delete(sessionTable).where(eq(sessionTable.userId, id)).run();
  addLog('ADMIN', 'SECURITY', `Admin manually set device secret for user ${existingUser.username}`);
  return secretValue;
}

export function deleteUser(id: string, requestingUser: SessionUser): void {
  if (id === requestingUser.userId) {
    throw new HttpError(400, 'Cannot delete your own account');
  }
  const existingUser = getUserById(id);
  if (!existingUser) {
    throw new HttpError(404, 'User not found');
  }
  if (existingUser.role === 'admin') {
    if (requestingUser.role !== 'admin') {
      throw new HttpError(403, 'Only admins can delete admin accounts');
    }
    const adminCount = getAdminCount();
    if (adminCount <= 1) {
      throw new HttpError(400, 'Cannot delete the last admin');
    }
  }
  if (existingUser.isDefault === 1) {
    throw new HttpError(403, 'Cannot delete the default admin account');
  }
  const affectedDeviceIds = deleteUserRepo(id);
  for (const devId of affectedDeviceIds) {
    socketService.invalidateDeviceOwner(devId);
  }
  addLog('ADMIN', 'USER', `User ${existingUser.username} deleted by admin`);
}

export { HttpError } from '../../shared/errors/index.js';
