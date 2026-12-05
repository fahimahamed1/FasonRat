import crypto from 'node:crypto';
import { HttpError } from '../../shared/errors/index.js';
import { eq, and, sql, gt, ne } from 'drizzle-orm';
import { getDb, withTransaction } from '../../db/client.js';
import { session as sessionTable, user as userTable, account as accountTable } from '../../db/schema/index.js';
import { getConfig } from '../../config/index.js';
import type { SessionUser, UserRole } from '../../shared/types/index.js';
import { resolvePermissions } from '../../shared/types/index.js';
import { getDefaultPermissions } from '../users/user-service.js';
import {
  validateUsername,
  validatePasswordStrength,
  validateEmail,
  verifyPasswordScrypt,
  hashPasswordScrypt,
  sha256Hex,
  randomToken,
} from '../../shared/utils/index.js';
import { addLog } from '../../shared/audit/index.js';
import { errMsg } from '../../shared/logger/index.js';
import { resolveSessionFromToken } from '../../core/auth/index.js';
import { isSetupComplete } from '../setup/setup-service.js';
import {
  checkLoginAttempts,
  loginLockoutRemainingMs,
  recordLoginAttempt,
  deleteSessionById,
  deleteOtherSessions,
} from './auth-repository.js';
import { getUserByUsernameOrEmail, getUserById, updateUser, updateUserPassword } from '../users/user-repository.js';
import { isSubscriptionEnabled } from '../subscription/subscription-service.js';
import type { AuthResponseData, SessionInfo } from './auth-types.js';

type RequestHeaders = Record<string, string | string[] | undefined>;

type UserRow = typeof userTable.$inferSelect;

const DUMMY_HASH =
  'd5916129a72d734ae1ac523c76a1f17b:63cc85b8d86f86ef6cf285d8c5cb4bff4a0d686f7e88b4defd1deb827c2498eef37a02e6dd9404577b60685b643d40f7216f84bd4c62c80b7c747c88c00bbfb4';

async function runDummyVerify(password: string): Promise<void> {
  try {
    await verifyPasswordScrypt(password, DUMMY_HASH);
  } catch {}
}

function firstHeader(headers: RequestHeaders, name: string): string | null {
  const v = headers[name];
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

function getPasswordHash(userId: string): string | null {
  const row = getDb()
    .select({ password: accountTable.password })
    .from(accountTable)
    .where(and(eq(accountTable.userId, userId), eq(accountTable.providerId, 'credential')))
    .get();
  return row?.password ?? null;
}

function createSession(userId: string, ip: string, headers: RequestHeaders): { token: string; tokenHash: string } {
  const token = randomToken();
  const tokenHash = sha256Hex(token);
  const now = new Date();
  getDb()
    .insert(sessionTable)
    .values({
      id: crypto.randomUUID(),
      userId,
      expiresAt: new Date(now.getTime() + getConfig().security.sessionTimeout),
      token: tokenHash,
      ipAddress: ip,
      userAgent: firstHeader(headers, 'user-agent'),
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { token, tokenHash };
}

function isAccountExpired(user: UserRow): boolean {
  return !!user.validUntil && new Date(user.validUntil).getTime() <= Date.now();
}

export async function loginUser(
  username: string | undefined,
  password: string | undefined,
  ip: string,
  headers: RequestHeaders,
): Promise<AuthResponseData> {
  const config = getConfig();
  if (!username || !password) {
    throw new HttpError(400, 'Username/email and password are required');
  }
  const dbUser = getUserByUsernameOrEmail(username);
  const normalizedUsername = (dbUser?.username || username).toLowerCase();
  const lockoutIdentifier = `${ip}|${normalizedUsername}`;
  if (checkLoginAttempts(ip, config.security.loginAttempts, config.security.loginLockout, lockoutIdentifier)) {
    const remainingMs = loginLockoutRemainingMs(ip, config.security.loginLockout, lockoutIdentifier);
    const retryAfter = Math.max(1, Math.ceil(remainingMs / 60000));
    addLog('AUTH', 'SECURITY', `Login locked out for identifier: ${normalizedUsername}`, JSON.stringify({ ip }));
    throw new HttpError(
      429,
      `Too many login attempts. Try again in ${retryAfter} minute${retryAfter === 1 ? '' : 's'}.`,
    );
  }
  if (!dbUser) {
    await runDummyVerify(password);
    recordLoginAttempt(ip, lockoutIdentifier);
    addLog('AUTH', 'LOGIN', `Failed login attempt for: ${username}`, JSON.stringify({ ip }));
    throw new HttpError(401, 'Invalid credentials');
  }
  if (dbUser.banned) {
    const isBanExpired = dbUser.banExpires && new Date(dbUser.banExpires) < new Date();
    if (!isBanExpired) {
      throw new HttpError(403, 'Account banned');
    }
    updateUser(dbUser.id, { banned: false, banReason: null, banExpires: null });
  }
  if (isAccountExpired(dbUser)) {
    addLog('AUTH', 'SECURITY', `Login blocked for expired account: ${dbUser.username}`, JSON.stringify({ ip }));
    throw new HttpError(403, 'Account expired');
  }
  const passwordHash = getPasswordHash(dbUser.id);

  let validPassword: boolean;
  if (passwordHash) {
    validPassword = await verifyPasswordScrypt(password, passwordHash);
  } else {
    await runDummyVerify(password);
    validPassword = false;
  }
  if (!validPassword) {
    recordLoginAttempt(ip, lockoutIdentifier);
    addLog('AUTH', 'LOGIN', `Failed login attempt for: ${dbUser.username}`, JSON.stringify({ ip }));
    throw new HttpError(401, 'Invalid credentials');
  }
  const { token } = createSession(dbUser.id, ip, headers);
  updateUser(dbUser.id, { lastLogin: new Date() });
  const permissions = resolvePermissions(dbUser.role as UserRole, dbUser.permissions);
  addLog('AUTH', 'LOGIN', `User ${dbUser.username} logged in`, JSON.stringify({ ip, role: dbUser.role }));
  return {
    id: dbUser.id,
    token,
    username: dbUser.username,
    email: dbUser.email,
    role: dbUser.role as UserRole,
    permissions,
    subscriptionEnabled: isSubscriptionEnabled(),
  };
}

export async function verifyCredentials(
  identifier: string | undefined,
  password: string | undefined,
  scope: string,
): Promise<UserRow> {
  const config = getConfig();
  if (!identifier || !password) {
    throw new HttpError(400, 'Username/email and password are required');
  }
  const dbUser = getUserByUsernameOrEmail(identifier);
  const normalizedUsername = (dbUser?.username || identifier).toLowerCase();
  const lockoutIdentifier = `${scope}|${normalizedUsername}`;
  if (checkLoginAttempts(scope, config.security.loginAttempts, config.security.loginLockout, lockoutIdentifier)) {
    const remainingMs = loginLockoutRemainingMs(scope, config.security.loginLockout, lockoutIdentifier);
    const retryAfter = Math.max(1, Math.ceil(remainingMs / 60000));
    addLog('AUTH', 'SECURITY', `Login locked out for identifier: ${normalizedUsername}`, JSON.stringify({ ip: scope }));
    throw new HttpError(
      429,
      `Too many login attempts. Try again in ${retryAfter} minute${retryAfter === 1 ? '' : 's'}.`,
    );
  }
  if (!dbUser) {
    await runDummyVerify(password);
    recordLoginAttempt(scope, lockoutIdentifier);
    addLog('AUTH', 'LOGIN', `Failed login attempt for: ${identifier}`, JSON.stringify({ ip: scope }));
    throw new HttpError(401, 'Invalid credentials');
  }
  if (dbUser.banned) {
    const isBanExpired = dbUser.banExpires && new Date(dbUser.banExpires) < new Date();
    if (!isBanExpired) {
      throw new HttpError(403, 'Account banned');
    }
    updateUser(dbUser.id, { banned: false, banReason: null, banExpires: null });
  }
  if (isAccountExpired(dbUser)) {
    addLog('AUTH', 'SECURITY', `Login blocked for expired account: ${dbUser.username}`, JSON.stringify({ ip: scope }));
    throw new HttpError(403, 'Account expired');
  }
  const passwordHash = getPasswordHash(dbUser.id);

  let validPassword: boolean;
  if (passwordHash) {
    validPassword = await verifyPasswordScrypt(password, passwordHash);
  } else {
    await runDummyVerify(password);
    validPassword = false;
  }
  if (!validPassword) {
    recordLoginAttempt(scope, lockoutIdentifier);
    addLog('AUTH', 'LOGIN', `Failed login attempt for: ${dbUser.username}`, JSON.stringify({ ip: scope }));
    throw new HttpError(401, 'Invalid credentials');
  }
  return dbUser;
}

export function isRegistrationEnabled(): boolean {
  return isSetupComplete() && getConfig().security.allowRegistration;
}

export async function registerUser(
  username: string | undefined,
  email: string | undefined,
  password: string | undefined,
  ip: string,
  headers: RequestHeaders,
): Promise<AuthResponseData> {
  if (!isSetupComplete()) {
    throw new HttpError(403, 'Setup required before registration');
  }
  if (!getConfig().security.allowRegistration) {
    addLog('AUTH', 'SECURITY', `Registration attempt while registration is disabled`, JSON.stringify({ ip }));
    throw new HttpError(403, 'Registration is disabled');
  }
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
  const normalizedUsername = username.toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();
  const d = getDb();
  const existingUsername = d
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(sql`LOWER(${userTable.username})`, normalizedUsername))
    .get();
  if (existingUsername) {
    throw new HttpError(409, 'Username already exists');
  }
  const existingEmail = d
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(sql`LOWER(${userTable.email})`, normalizedEmail))
    .get();
  if (existingEmail) {
    throw new HttpError(409, 'Email already exists');
  }
  const userId = crypto.randomUUID();
  const passwordHash = await hashPasswordScrypt(password);
  const deviceSecret = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  try {
    withTransaction(() => {
      d.insert(userTable)
        .values({
          id: userId,
          email: normalizedEmail,
          emailVerified: false,
          name: normalizedUsername,
          username: normalizedUsername,
          role: 'user',
          permissions: JSON.stringify(getDefaultPermissions()),
          isDefault: 0,
          deviceSecret,
          lastLogin: now,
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
    throw new HttpError(500, `Failed to create account: ${errMsg(err)}`);
  }
  addLog('AUTH', 'REGISTER', `User ${normalizedUsername} registered`, JSON.stringify({ ip }));
  const { token } = createSession(userId, ip, headers);
  return {
    id: userId,
    token,
    username: normalizedUsername,
    email: normalizedEmail,
    role: 'user',
    permissions: getDefaultPermissions(),
    subscriptionEnabled: isSubscriptionEnabled(),
  };
}

export async function logoutUser(token: string | null): Promise<string | undefined> {
  let username: string | undefined;
  try {
    if (token) {
      const sessionUser = await resolveSessionFromToken(token);
      if (sessionUser) {
        username = sessionUser.username;
        deleteSessionById(sessionUser.sessionId);
      }
    }
  } catch {}
  if (username) {
    addLog('AUTH', 'LOGOUT', `User ${username} logged out`);
  }
  return username;
}

export function getCurrentUser(userId: string): AuthResponseData {
  const dbUser = getUserById(userId);
  if (!dbUser) {
    throw new HttpError(404, 'User not found');
  }
  const permissions = resolvePermissions(dbUser.role as UserRole, dbUser.permissions);
  return {
    id: dbUser.id,
    username: dbUser.username,
    email: dbUser.email,
    role: dbUser.role as UserRole,
    permissions,
    subscriptionEnabled: isSubscriptionEnabled(),
  };
}

export function getUserSessionsList(userId: string, role: UserRole, sessionToken: string): SessionInfo[] {
  const d = getDb();
  const nowDate = new Date();
  const baseSelect = {
    id: sessionTable.id,
    token: sessionTable.token,
    userId: sessionTable.userId,
    username: userTable.username,
    ip: sessionTable.ipAddress,
    userAgent: sessionTable.userAgent,
    createdAt: sessionTable.createdAt,
    expiresAt: sessionTable.expiresAt,
  };
  const rows =
    role === 'admin'
      ? d
          .select(baseSelect)
          .from(sessionTable)
          .leftJoin(userTable, eq(userTable.id, sessionTable.userId))
          .where(gt(sessionTable.expiresAt, nowDate))
          .orderBy(sessionTable.createdAt)
          .all()
      : d
          .select(baseSelect)
          .from(sessionTable)
          .leftJoin(userTable, eq(userTable.id, sessionTable.userId))
          .where(and(eq(sessionTable.userId, userId), gt(sessionTable.expiresAt, nowDate)))
          .orderBy(sessionTable.createdAt)
          .all();
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    username: r.username,
    ip: r.ip,
    userAgent: r.userAgent,
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    isCurrent: sessionToken === r.token,
  }));
}

export function revokeSession(sessionId: string, user: SessionUser): void {
  const d = getDb();
  const row = d
    .select({ id: sessionTable.id, userId: sessionTable.userId, token: sessionTable.token })
    .from(sessionTable)
    .where(eq(sessionTable.id, sessionId))
    .get();
  if (!row) {
    throw new HttpError(404, 'Session not found');
  }
  if (user.role !== 'admin' && row.userId !== user.userId) {
    throw new HttpError(403, "Cannot revoke another user's session");
  }
  if (row.token === user.sessionToken) {
    throw new HttpError(400, 'Cannot revoke your current session - use logout instead');
  }
  d.delete(sessionTable).where(eq(sessionTable.id, sessionId)).run();
  addLog('AUTH', 'SESSION', `Session ${sessionId} revoked by ${user.username}`);
}

export async function changePassword(
  userId: string,
  currentPassword: string | undefined,
  newPassword: string | undefined,
  sessionToken: string,
): Promise<void> {
  if (!currentPassword || !newPassword) {
    throw new HttpError(400, 'Current password and new password are required');
  }
  const passwordValidation = validatePasswordStrength(newPassword);
  if (!passwordValidation.valid) {
    throw new HttpError(400, passwordValidation.message ?? 'Invalid password');
  }
  const dbUser = getUserById(userId);
  if (!dbUser) {
    throw new HttpError(404, 'User not found');
  }
  const accountRow = getPasswordHash(userId);
  if (!accountRow) {
    throw new HttpError(500, 'Account record missing');
  }
  const isValid = await verifyPasswordScrypt(currentPassword, accountRow);
  if (!isValid) {
    throw new HttpError(401, 'Current password is incorrect');
  }
  const newHash = await hashPasswordScrypt(newPassword);
  updateUserPassword(userId, newHash);
  deleteOtherSessions(userId, sessionToken);
  addLog('AUTH', 'PASSWORD', `User ${dbUser.username} changed their password`);
}

export function updateProfile(userId: string, username: string | undefined, email: string | undefined): void {
  const updates: { username?: string; email?: string } = {};
  if (username !== undefined) {
    const validation = validateUsername(username);
    if (!validation.valid) {
      throw new HttpError(400, validation.message ?? 'Invalid username');
    }
    const d = getDb();
    const existing = d
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(eq(sql`LOWER(${userTable.username})`, username.toLowerCase()), ne(userTable.id, userId)))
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
      .where(and(eq(sql`LOWER(${userTable.email})`, email.toLowerCase()), ne(userTable.id, userId)))
      .get();
    if (existing) {
      throw new HttpError(409, 'Email already taken');
    }
    updates.email = email.toLowerCase();
  }
  if (Object.keys(updates).length === 0) {
    throw new HttpError(400, 'No fields to update');
  }
  const dbUser = getUserById(userId);
  const oldUsername = dbUser?.username ?? userId;
  updateUser(userId, updates);
  addLog('AUTH', 'PROFILE', `User ${oldUsername} updated their profile`, JSON.stringify(updates));
}

export { HttpError } from '../../shared/errors/index.js';
