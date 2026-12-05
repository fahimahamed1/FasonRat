import { eq, and, desc, sql, count, or } from 'drizzle-orm';
import { getDb, withTransaction } from '../../db/client.js';
import { user, account, clients, buildRecords } from '../../db/schema/index.js';
import type * as schema from '../../db/schema/index.js';
import type { Permission, UserRole } from '../../shared/types/index.js';
import { resolvePermissions } from '../../shared/types/index.js';
import { removeApk, removeObjects } from '../../core/storage/index.js';
import { listClientFileStoragePaths } from '../devices/file-repository.js';
import { listScreenshotPathsByUser } from '../subscription/subscription-repository.js';
import { removeScreenshots } from '../subscription/subscription-storage.js';

export {
  getUserDeviceSecret,
  getAllDeviceSecrets,
  getOrCreateUserDeviceSecret,
  setUserDeviceSecret,
} from '../../core/auth/device-secret-store.js';

export type User = typeof schema.user.$inferSelect;

export function getUserByUsernameOrEmail(identifier: string): User | undefined {
  const d = getDb();
  const lowerIdent = identifier.toLowerCase();
  return d
    .select()
    .from(user)
    .where(or(eq(sql`LOWER(${user.username})`, lowerIdent), eq(sql`LOWER(${user.email})`, lowerIdent)))
    .get();
}

export function getUserById(id: string): User | undefined {
  const d = getDb();
  return d.select().from(user).where(eq(user.id, id)).get();
}

export function getAllUsers(): Array<User> {
  const d = getDb();
  return d
    .select({
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      image: user.image,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      role: user.role,
      banned: user.banned,
      banReason: user.banReason,
      banExpires: user.banExpires,
      username: user.username,
      permissions: user.permissions,
      isDefault: user.isDefault,
      lastLogin: user.lastLogin,
      deviceSecret: user.deviceSecret,
      validUntil: user.validUntil,
    })
    .from(user)
    .orderBy(desc(user.createdAt))
    .all();
}

export function updateUser(
  id: string,
  data: {
    username?: string;
    email?: string;
    role?: 'admin' | 'user';
    permissions?: string;
    isDefault?: number;
    lastLogin?: Date;
    banned?: boolean;
    banReason?: string | null;
    banExpires?: Date | null;
    validUntil?: Date | null;
  },
): boolean {
  const d = getDb();
  const updates = { ...data, updatedAt: new Date() };
  const result = d.update(user).set(updates).where(eq(user.id, id)).run();
  return result.changes > 0;
}

export function updateUserPassword(userId: string, passwordHash: string): boolean {
  const d = getDb();
  const result = d
    .update(account)
    .set({ password: passwordHash, updatedAt: new Date() })
    .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
    .run();
  return result.changes > 0;
}

export function deleteUser(id: string): string[] {
  const d = getDb();
  const affectedDevices = d.select({ id: clients.id }).from(clients).where(eq(clients.ownerId, id)).all();

  for (const dev of affectedDevices) {
    const paths = listClientFileStoragePaths(dev.id);
    if (paths.length > 0) removeObjects(paths);
  }
  const screenshotPaths = listScreenshotPathsByUser(id);
  withTransaction(() => {
    d.delete(buildRecords).where(eq(buildRecords.userId, id)).run();
    d.delete(user).where(eq(user.id, id)).run();
  });
  if (screenshotPaths.length > 0) removeScreenshots(screenshotPaths);
  removeApk(id);
  return affectedDevices.map((d) => d.id);
}

export function getAdminCount(): number {
  const d = getDb();
  const result = d.select({ count: count() }).from(user).where(eq(user.role, 'admin')).get();
  return result?.count ?? 0;
}

export function getUserPermissions(id: string): Permission[] {
  const d = getDb();
  const row = d.select({ role: user.role, permissions: user.permissions }).from(user).where(eq(user.id, id)).get();
  if (!row) return [];
  return resolvePermissions(row.role as UserRole, row.permissions);
}
