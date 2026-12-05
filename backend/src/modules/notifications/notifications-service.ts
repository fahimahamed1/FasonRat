import { eq, and, desc, count } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { userNotifications } from '../../db/schema/index.js';
import { log, errMsg } from '../../shared/logger/index.js';

export interface UserNotificationItem {
  id: number;
  title: string;
  message: string;
  read: boolean;
  createdAt: Date;
}

export function createUserNotification(userId: string, title: string, message: string): void {
  try {
    getDb().insert(userNotifications).values({ userId, title, message }).run();
  } catch (err) {
    log.warn(`Failed to create notification for user ${userId}: ${errMsg(err)}`);
  }
}

export function listUserNotifications(userId: string): { notifications: UserNotificationItem[]; unread: number } {
  const d = getDb();
  const notifications = d
    .select()
    .from(userNotifications)
    .where(eq(userNotifications.userId, userId))
    .orderBy(desc(userNotifications.createdAt))
    .limit(50)
    .all();
  const unreadRow = d
    .select({ total: count() })
    .from(userNotifications)
    .where(and(eq(userNotifications.userId, userId), eq(userNotifications.read, false)))
    .get();
  return { notifications, unread: unreadRow?.total ?? 0 };
}

export function markNotificationRead(userId: string, id: number): boolean {
  const result = getDb()
    .update(userNotifications)
    .set({ read: true })
    .where(and(eq(userNotifications.id, id), eq(userNotifications.userId, userId)))
    .run();
  return result.changes > 0;
}

export function markAllNotificationsRead(userId: string): number {
  const result = getDb()
    .update(userNotifications)
    .set({ read: true })
    .where(and(eq(userNotifications.userId, userId), eq(userNotifications.read, false)))
    .run();
  return Number(result.changes);
}
