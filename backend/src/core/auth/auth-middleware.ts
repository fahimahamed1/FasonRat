import { eq, and, gt } from 'drizzle-orm';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { getDb } from '../../db/client.js';
import { user, session, clients } from '../../db/schema/index.js';
import { resolvePermissions, type SessionUser, type UserRole, type Permission } from '../../shared/types/index.js';
import { getUserDeviceSecret, getAllDeviceSecrets } from './device-secret-store.js';
import { safeEqualSecret, sha256Hex } from '../../shared/utils/index.js';
import { log, errMsg } from '../../shared/logger/index.js';

export type AuthUser = typeof user.$inferSelect;

export function getUserById(id: string): AuthUser | undefined {
  return getDb().select().from(user).where(eq(user.id, id)).get();
}

export async function resolveSessionFromToken(token: string): Promise<SessionUser | null> {
  try {
    const tokenHash = sha256Hex(token);
    const row = getDb()
      .select({
        sessionId: session.id,
        tokenHash: session.token,
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        banned: user.banned,
        validUntil: user.validUntil,
      })
      .from(session)
      .innerJoin(user, eq(user.id, session.userId))
      .where(and(eq(session.token, tokenHash), gt(session.expiresAt, new Date())))
      .get();
    if (!row || row.banned) return null;
    if (row.validUntil && new Date(row.validUntil).getTime() <= Date.now()) return null;
    return {
      userId: row.userId,
      username: row.username,
      email: row.email,
      role: row.role as UserRole,
      permissions: resolvePermissions(row.role as UserRole, row.permissions),
      sessionId: row.sessionId,
      sessionToken: row.tokenHash,
    };
  } catch (err) {
    log.warn(`Session check failed: ${errMsg(err)}`);
    return null;
  }
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.toLowerCase().startsWith('bearer ')) return null;
  return header.substring(7) || null;
}

export async function authMiddleware(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    const token = bearerToken(request);
    if (!token) return reply.code(401).send({ success: false, error: 'Authentication required' });

    const sessionUser = await resolveSessionFromToken(token);
    if (!sessionUser) return reply.code(401).send({ success: false, error: 'Invalid or expired session' });

    request.user = sessionUser;
  } catch (err) {
    log.warn(`Auth failed: ${errMsg(err)}`);
    reply.code(401).send({ success: false, error: 'Invalid session' });
  }
}

export function requirePermission(permission: Permission) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = request.user;
    if (!user) return reply.code(401).send({ success: false, error: 'Authentication required' });
    if (!user.permissions?.includes(permission)) {
      return reply.code(403).send({ success: false, error: 'Insufficient permissions' });
    }
  };
}

export function hasPermission(user: SessionUser | undefined, permission: Permission): boolean {
  return !!user?.permissions?.includes(permission);
}

export function getRequestUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw new Error('Request user not set, auth guard must run first');
  return request.user;
}

export async function resolveDeviceToken(
  request: FastifyRequest,
): Promise<{ deviceId: string; ownerId: string | null } | null> {
  const token = bearerToken(request);
  if (!token) return null;

  const rawDeviceId = request.headers['x-device-id'];
  const deviceId = Array.isArray(rawDeviceId) ? String(rawDeviceId[0] || '') : String(rawDeviceId || '');
  if (!deviceId) return null;

  const existing = getDb().select({ ownerId: clients.ownerId }).from(clients).where(eq(clients.id, deviceId)).get();
  if (existing?.ownerId) {
    const expected = getUserDeviceSecret(existing.ownerId);
    if (expected && safeEqualSecret(token, expected)) return { deviceId, ownerId: existing.ownerId };
    log.warn(`Device auth failed for ${deviceId} (owner-bound secret mismatch)`);
    return null;
  }

  for (const { userId, deviceSecret } of getAllDeviceSecrets()) {
    if (safeEqualSecret(token, deviceSecret)) return { deviceId, ownerId: userId };
  }

  log.warn(`Device auth failed for ${deviceId}`);
  return null;
}

export async function deviceTokenGuard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const info = await resolveDeviceToken(request);
  if (!info) return reply.code(401).send({ success: false, error: 'Invalid device token' });
  request.deviceAuth = info;
}

export function getRequestDevice(request: FastifyRequest): { deviceId: string; ownerId: string | null } {
  if (!request.deviceAuth) throw new Error('Device auth not set, deviceTokenGuard must run first');
  return request.deviceAuth;
}
