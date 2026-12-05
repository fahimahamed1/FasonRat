import { eq, desc, and, gt, or, like, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import {
  subscriptionSettings,
  paymentMethods,
  subscriptions,
  paymentRequests,
  user as userTable,
} from '../../db/schema/index.js';

export type SubscriptionSettingsRow = typeof subscriptionSettings.$inferSelect;
export type PaymentMethodRow = typeof paymentMethods.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type PaymentRequestRow = typeof paymentRequests.$inferSelect;
export type NewPaymentMethod = typeof paymentMethods.$inferInsert;
export type PaymentRequestInsert = typeof paymentRequests.$inferInsert;

export type AdminPaymentRequestRow = PaymentRequestRow & { username: string | null };

export function getSubscriptionSettingsRow(): SubscriptionSettingsRow | undefined {
  return getDb().select().from(subscriptionSettings).where(eq(subscriptionSettings.id, 1)).get();
}

export function insertSubscriptionSettingsRow(): SubscriptionSettingsRow {
  const d = getDb();
  d.insert(subscriptionSettings).values({ id: 1 }).onConflictDoNothing().run();
  return d.select().from(subscriptionSettings).where(eq(subscriptionSettings.id, 1)).get()!;
}

export function updateSubscriptionSettingsRow(
  values: Partial<Omit<SubscriptionSettingsRow, 'id'>>,
): SubscriptionSettingsRow {
  const d = getDb();
  d.update(subscriptionSettings)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(subscriptionSettings.id, 1))
    .run();
  return d.select().from(subscriptionSettings).where(eq(subscriptionSettings.id, 1)).get()!;
}

export function listPaymentMethods(includeDisabled: boolean): PaymentMethodRow[] {
  const d = getDb();
  const query = d.select().from(paymentMethods);
  return (includeDisabled ? query : query.where(eq(paymentMethods.enabled, true)))
    .orderBy(paymentMethods.sortOrder, paymentMethods.id)
    .all();
}

export function getPaymentMethodById(id: number): PaymentMethodRow | undefined {
  return getDb().select().from(paymentMethods).where(eq(paymentMethods.id, id)).get();
}

export function insertPaymentMethod(values: NewPaymentMethod): PaymentMethodRow {
  const d = getDb();
  const result = d.insert(paymentMethods).values(values).run();
  const id = Number(result.lastInsertRowid);
  return d.select().from(paymentMethods).where(eq(paymentMethods.id, id)).get()!;
}

export function updatePaymentMethod(
  id: number,
  values: Partial<Omit<PaymentMethodRow, 'id' | 'createdAt'>>,
): PaymentMethodRow | undefined {
  const d = getDb();
  const result = d
    .update(paymentMethods)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(paymentMethods.id, id))
    .run();
  if (result.changes === 0) return undefined;
  return d.select().from(paymentMethods).where(eq(paymentMethods.id, id)).get();
}

export function deletePaymentMethod(id: number): boolean {
  const result = getDb().delete(paymentMethods).where(eq(paymentMethods.id, id)).run();
  return result.changes > 0;
}

export function getSubscriptionByUserId(userId: string): SubscriptionRow | undefined {
  return getDb().select().from(subscriptions).where(eq(subscriptions.userId, userId)).get();
}

export function createSubscription(userId: string): SubscriptionRow {
  const d = getDb();
  d.insert(subscriptions).values({ userId }).onConflictDoNothing().run();
  return d.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get()!;
}

export function getOrCreateSubscriptionRow(userId: string): SubscriptionRow {
  return getSubscriptionByUserId(userId) ?? createSubscription(userId);
}

export function updateSubscription(
  userId: string,
  values: Partial<Omit<SubscriptionRow, 'id' | 'userId'>>,
): SubscriptionRow {
  const d = getDb();
  d.update(subscriptions)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(subscriptions.userId, userId))
    .run();
  return d.select().from(subscriptions).where(eq(subscriptions.userId, userId)).get()!;
}

export function insertPaymentRequest(values: PaymentRequestInsert): PaymentRequestRow {
  const d = getDb();
  const result = d.insert(paymentRequests).values(values).run();
  const id = Number(result.lastInsertRowid);
  return d.select().from(paymentRequests).where(eq(paymentRequests.id, id)).get()!;
}

export function getPaymentRequestById(id: number): PaymentRequestRow | undefined {
  return getDb().select().from(paymentRequests).where(eq(paymentRequests.id, id)).get();
}

export function getPendingPaymentRequestByUser(userId: string): PaymentRequestRow | undefined {
  return getDb()
    .select()
    .from(paymentRequests)
    .where(and(eq(paymentRequests.userId, userId), eq(paymentRequests.status, 'pending')))
    .get();
}

export function getPaymentRequestByTxid(txid: string): PaymentRequestRow | undefined {
  return getDb().select().from(paymentRequests).where(eq(paymentRequests.txid, txid)).get();
}

export function listPaymentRequestsByUser(userId: string, limit: number): PaymentRequestRow[] {
  return getDb()
    .select()
    .from(paymentRequests)
    .where(eq(paymentRequests.userId, userId))
    .orderBy(desc(paymentRequests.createdAt))
    .limit(limit)
    .all();
}

export function getLatestPaymentRequestByUser(userId: string): PaymentRequestRow | undefined {
  return getDb()
    .select()
    .from(paymentRequests)
    .where(eq(paymentRequests.userId, userId))
    .orderBy(desc(paymentRequests.id))
    .get();
}

export function updatePaymentRequest(
  id: number,
  values: Partial<Omit<PaymentRequestRow, 'id' | 'userId' | 'createdAt'>>,
): boolean {
  const result = getDb()
    .update(paymentRequests)
    .set(values)
    .where(eq(paymentRequests.id, id))
    .run();
  return result.changes > 0;
}

const ADMIN_SELECT = {
  id: paymentRequests.id,
  userId: paymentRequests.userId,
  methodId: paymentRequests.methodId,
  methodName: paymentRequests.methodName,
  currency: paymentRequests.currency,
  network: paymentRequests.network,
  amount: paymentRequests.amount,
  txid: paymentRequests.txid,
  screenshotPath: paymentRequests.screenshotPath,
  screenshotName: paymentRequests.screenshotName,
  screenshotMime: paymentRequests.screenshotMime,
  periodDays: paymentRequests.periodDays,
  status: paymentRequests.status,
  adminNote: paymentRequests.adminNote,
  rejectReason: paymentRequests.rejectReason,
  reviewedBy: paymentRequests.reviewedBy,
  reviewedByName: paymentRequests.reviewedByName,
  reviewedAt: paymentRequests.reviewedAt,
  createdAt: paymentRequests.createdAt,
  username: userTable.username,
};

export function listPaymentRequestsAdmin(filter: {
  status?: 'pending' | 'approved' | 'rejected';
  search?: string;
}): AdminPaymentRequestRow[] {
  const d = getDb();
  const conditions = [];
  if (filter.status) conditions.push(eq(paymentRequests.status, filter.status));
  if (filter.search) {
    const term = `%${filter.search.toLowerCase()}%`;
    conditions.push(
      or(
        like(sql`LOWER(${paymentRequests.txid})`, term),
        like(sql`LOWER(${userTable.username})`, term),
      )!,
    );
  }
  const query = d.select(ADMIN_SELECT).from(paymentRequests).leftJoin(userTable, eq(userTable.id, paymentRequests.userId));
  return (conditions.length > 0 ? query.where(and(...conditions)) : query)
    .orderBy(desc(paymentRequests.createdAt))
    .limit(500)
    .all();
}

export function getPaymentRequestWithUser(id: number): AdminPaymentRequestRow | undefined {
  return getDb()
    .select(ADMIN_SELECT)
    .from(paymentRequests)
    .leftJoin(userTable, eq(userTable.id, paymentRequests.userId))
    .where(eq(paymentRequests.id, id))
    .get();
}

export function listScreenshotPathsByUser(userId: string): string[] {
  const rows = getDb()
    .select({ path: paymentRequests.screenshotPath })
    .from(paymentRequests)
    .where(eq(paymentRequests.userId, userId))
    .all();
  return rows.map((r) => r.path).filter((p): p is string => !!p);
}

export function countActiveSubscriptions(): number {
  const d = getDb();
  const rows = d
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(gt(subscriptions.periodEnd, new Date()))
    .all();
  return rows.length;
}
