import crypto from 'node:crypto';
import { eq, and, isNull } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { user } from '../../db/schema/index.js';

export function getUserDeviceSecret(userId: string): string | null {
  const row = getDb().select({ deviceSecret: user.deviceSecret }).from(user).where(eq(user.id, userId)).get();
  return row?.deviceSecret ?? null;
}

export function getAllDeviceSecrets(): Array<{ userId: string; deviceSecret: string }> {
  return getDb()
    .select({ userId: user.id, deviceSecret: user.deviceSecret })
    .from(user)
    .all()
    .filter((r): r is { userId: string; deviceSecret: string } => !!r.deviceSecret);
}

export function getOrCreateUserDeviceSecret(userId: string): string {
  const db = getDb();
  const row = db.select({ deviceSecret: user.deviceSecret }).from(user).where(eq(user.id, userId)).get();
  if (row?.deviceSecret) return row.deviceSecret;

  const secret = crypto.randomBytes(24).toString('base64url');
  db.update(user)
    .set({ deviceSecret: secret, updatedAt: new Date() })
    .where(and(eq(user.id, userId), isNull(user.deviceSecret)))
    .run();

  const finalRow = db.select({ deviceSecret: user.deviceSecret }).from(user).where(eq(user.id, userId)).get();
  return finalRow?.deviceSecret ?? secret;
}

export function setUserDeviceSecret(userId: string, secret: string): boolean {
  const result = getDb()
    .update(user)
    .set({ deviceSecret: secret, updatedAt: new Date() })
    .where(eq(user.id, userId))
    .run();
  return result.changes > 0;
}
