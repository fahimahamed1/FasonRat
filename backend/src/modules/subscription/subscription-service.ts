import { HttpError } from '../../shared/errors/index.js';
import { addLog } from '../../shared/audit/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { user as userTable } from '../../db/schema/index.js';
import type { SessionUser } from '../../shared/types/index.js';
import { createUserNotification } from '../notifications/notifications-service.js';
import {
  getSubscriptionSettingsRow,
  insertSubscriptionSettingsRow,
  updateSubscriptionSettingsRow,
  listPaymentMethods,
  getPaymentMethodById,
  insertPaymentMethod,
  updatePaymentMethod,
  deletePaymentMethod,
  getSubscriptionByUserId,
  getOrCreateSubscriptionRow,
  createSubscription,
  updateSubscription,
  insertPaymentRequest,
  getPendingPaymentRequestByUser,
  getPaymentRequestByTxid,
  listPaymentRequestsByUser,
  getLatestPaymentRequestByUser,
  countActiveSubscriptions,
  type SubscriptionSettingsRow,
  type SubscriptionRow,
  type PaymentRequestRow,
  type PaymentMethodRow,
} from './subscription-repository.js';
import { saveScreenshot, removeScreenshots } from './subscription-storage.js';
import type { SubscribeForm } from './subscription-dto.js';

export type SubscriptionStatus = 'trial' | 'active' | 'pending' | 'rejected' | 'expired' | 'none';

export interface PaymentRequestView {
  id: number;
  methodName: string;
  currency: string;
  network: string;
  amount: string;
  txid: string;
  hasScreenshot: boolean;
  status: 'pending' | 'approved' | 'rejected';
  periodDays: number;
  rejectReason: string | null;
  adminNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface SubscriptionPlanView {
  enabled: boolean;
  price: { cents: number; display: string; periodDays: number };
  trial: { enabled: boolean; days: number; startedAt: string | null; expiresAt: string | null };
  status: SubscriptionStatus;
  statusLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  daysRemaining: number | null;
  instructions: string;
  paymentMethods: Array<{ id: number; name: string; currency: string; network: string; walletAddress: string }>;
  pendingRequest: PaymentRequestView | null;
  recentRequests: PaymentRequestView[];
}

export interface SubscriptionSettingsView {
  enabled: boolean;
  monthlyPriceCents: number;
  priceDisplay: string;
  periodDays: number;
  trialEnabled: boolean;
  trialDays: number;
  paymentInstructions: string;
  updatedBy: string | null;
  updatedAt: string;
  paymentMethods: PaymentMethodRow[];
  activeSubscribers: number;
}

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  trial: 'Free Trial',
  active: 'Active',
  pending: 'Payment Pending',
  rejected: 'Rejected',
  expired: 'Expired',
  none: 'No Subscription',
};

let settingsCache: SubscriptionSettingsRow | null = null;

export function getSubscriptionSettings(): SubscriptionSettingsRow {
  if (settingsCache) return settingsCache;
  let row = getSubscriptionSettingsRow();
  if (!row) row = insertSubscriptionSettingsRow();
  settingsCache = row;
  return row;
}

export function isSubscriptionEnabled(): boolean {
  try {
    return getSubscriptionSettings().enabled;
  } catch (err) {
    log.warn(`Subscription settings read failed: ${errMsg(err)}`);
    return false;
  }
}

function invalidateSettingsCache(): void {
  settingsCache = null;
}

export function centsToUsdDisplay(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function toRequestView(row: PaymentRequestRow): PaymentRequestView {
  return {
    id: row.id,
    methodName: row.methodName,
    currency: row.currency,
    network: row.network,
    amount: row.amount,
    txid: row.txid,
    hasScreenshot: !!row.screenshotPath,
    status: row.status,
    periodDays: row.periodDays,
    rejectReason: row.rejectReason ?? null,
    adminNote: row.adminNote ?? null,
    reviewedByName: row.reviewedByName ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function getOrCreateSubscriptionWithTrial(userId: string): SubscriptionRow {
  let sub = getSubscriptionByUserId(userId);
  if (!sub) sub = createSubscription(userId);

  const settings = getSubscriptionSettings();
  if (settings.trialEnabled && !sub.trialStartedAt) {
    const now = new Date();
    const expires = new Date(now.getTime() + settings.trialDays * 86_400_000);
    sub = updateSubscription(userId, { trialStartedAt: now, trialExpiresAt: expires });
    addLog('SUBSCRIPTION', 'TRIAL', `User ${userId} started a ${settings.trialDays}-day free trial`);
  }
  return sub;
}

function deriveStatus(
  sub: SubscriptionRow,
  pending: PaymentRequestRow | undefined,
  latest: PaymentRequestRow | undefined,
): SubscriptionStatus {
  const now = Date.now();
  if (pending) return 'pending';
  if (sub.periodEnd && sub.periodEnd.getTime() > now) return 'active';
  if (sub.trialExpiresAt && sub.trialExpiresAt.getTime() > now) return 'trial';
  if (latest && latest.status === 'rejected') return 'rejected';
  if (sub.trialStartedAt || sub.periodEnd) return 'expired';
  return 'none';
}

// panels re-check auth when settings change
const settingsChangeListeners = new Set<() => void>();

export function onSubscriptionSettingsChange(listener: () => void): () => void {
  settingsChangeListeners.add(listener);
  return () => settingsChangeListeners.delete(listener);
}

function notifySubscriptionSettingsChanged(): void {
  for (const listener of settingsChangeListeners) {
    try {
      listener();
    } catch (err) {
      log.warn(`Subscription settings listener failed: ${errMsg(err)}`);
    }
  }
}

export function evaluateUserAccess(userId: string): { allowed: boolean; status: SubscriptionStatus } {
  const settings = getSubscriptionSettings();
  if (!settings.enabled) return { allowed: true, status: 'active' };
  const sub = getOrCreateSubscriptionWithTrial(userId);
  if (sub.exempt) return { allowed: true, status: 'active' };
  const now = Date.now();
  const active =
    (sub.periodEnd && sub.periodEnd.getTime() > now) ||
    (sub.trialExpiresAt && sub.trialExpiresAt.getTime() > now);
  return {
    allowed: !!active,
    status: deriveStatus(sub, getPendingPaymentRequestByUser(userId), getLatestPaymentRequestByUser(userId)),
  };
}

export function isUserExempt(userId: string): boolean {
  try {
    const sub = getSubscriptionByUserId(userId);
    return !!sub?.exempt;
  } catch {
    return false;
  }
}

export function getSubscriptionPlan(userId: string): SubscriptionPlanView {
  const settings = getSubscriptionSettings();
  if (!settings.enabled) {
    throw new HttpError(404, 'Subscription system is disabled', 'SUBSCRIPTION_DISABLED');
  }
  const sub = getOrCreateSubscriptionWithTrial(userId);
  const pending = getPendingPaymentRequestByUser(userId);
  const latest = getLatestPaymentRequestByUser(userId);
  const status = deriveStatus(sub, pending, latest);
  const now = Date.now();
  const periodEnd = sub.periodEnd;
  const trialEnd = sub.trialExpiresAt;
  const daysRemaining =
    periodEnd && periodEnd.getTime() > now
      ? Math.max(1, Math.ceil((periodEnd.getTime() - now) / 86_400_000))
      : trialEnd && trialEnd.getTime() > now
        ? Math.max(0, Math.ceil((trialEnd.getTime() - now) / 86_400_000))
        : null;

  return {
    enabled: true,
    price: {
      cents: settings.monthlyPriceCents,
      display: centsToUsdDisplay(settings.monthlyPriceCents),
      periodDays: settings.periodDays,
    },
    trial: {
      enabled: settings.trialEnabled,
      days: settings.trialDays,
      startedAt: sub.trialStartedAt ? sub.trialStartedAt.toISOString() : null,
      expiresAt: trialEnd ? trialEnd.toISOString() : null,
    },
    status,
    statusLabel: STATUS_LABELS[status],
    periodStart: sub.periodStart ? sub.periodStart.toISOString() : null,
    periodEnd: periodEnd ? periodEnd.toISOString() : null,
    daysRemaining,
    instructions: settings.paymentInstructions,
    paymentMethods: listPaymentMethods(false).map((m) => ({
      id: m.id,
      name: m.name,
      currency: m.currency,
      network: m.network,
      walletAddress: m.walletAddress,
    })),
    pendingRequest: pending ? toRequestView(pending) : null,
    recentRequests: listPaymentRequestsByUser(userId, 10).map(toRequestView),
  };
}

export function submitPaymentRequest(
  userId: string,
  username: string,
  form: SubscribeForm,
  screenshot: { buffer: Buffer; filename: string; mimeType: string } | null,
): PaymentRequestView {
  const settings = getSubscriptionSettings();
  if (!settings.enabled) {
    throw new HttpError(404, 'Subscription system is disabled', 'SUBSCRIPTION_DISABLED');
  }
  if (getPendingPaymentRequestByUser(userId)) {
    throw new HttpError(409, 'You already have a pending payment request awaiting review');
  }
  if (getPaymentRequestByTxid(form.txid)) {
    throw new HttpError(409, 'This transaction ID has already been submitted');
  }
  const method = getPaymentMethodById(form.methodId);
  if (!method) throw new HttpError(404, 'Payment method not found');
  if (!method.enabled) throw new HttpError(400, 'This payment method is currently disabled');

  let stored: { storagePath: string; originalName: string; mimeType: string } | null = null;
  if (screenshot && screenshot.buffer.length > 0) {
    try {
      stored = saveScreenshot(screenshot.buffer, screenshot.filename, screenshot.mimeType);
    } catch (err) {
      throw new HttpError(400, errMsg(err) || 'Invalid screenshot');
    }
  }

  try {
    const row = insertPaymentRequest({
      userId,
      methodId: method.id,
      methodName: method.name,
      currency: method.currency,
      network: method.network,
      amount: form.amount,
      txid: form.txid,
      screenshotPath: stored?.storagePath ?? null,
      screenshotName: stored?.originalName ?? null,
      screenshotMime: stored?.mimeType ?? null,
      periodDays: settings.periodDays,
      status: 'pending',
    });
    addLog(
      'SUBSCRIPTION',
      'PAYMENT',
      `User ${username} submitted a manual ${method.currency} payment (txid ${form.txid.slice(0, 16)}…)`,
    );
    return toRequestView(row);
  } catch (err) {
    if (stored) removeScreenshots([stored.storagePath]);
    if (String(err).includes('idx_payment_requests_txid')) {
      throw new HttpError(409, 'This transaction ID has already been submitted');
    }
    log.error(`Payment request insert failed: ${errMsg(err)}`);
    throw new HttpError(500, 'Failed to submit payment request');
  }
}

export function getSubscriptionSettingsView(): SubscriptionSettingsView {
  const settings = getSubscriptionSettings();
  return {
    enabled: settings.enabled,
    monthlyPriceCents: settings.monthlyPriceCents,
    priceDisplay: centsToUsdDisplay(settings.monthlyPriceCents),
    periodDays: settings.periodDays,
    trialEnabled: settings.trialEnabled,
    trialDays: settings.trialDays,
    paymentInstructions: settings.paymentInstructions,
    updatedBy: settings.updatedBy ?? null,
    updatedAt: settings.updatedAt.toISOString(),
    paymentMethods: listPaymentMethods(true),
    activeSubscribers: countActiveSubscriptions(),
  };
}

export function updateSubscriptionSettings(
  admin: SessionUser,
  body: {
    enabled?: boolean;
    monthlyPriceCents?: number;
    periodDays?: number;
    trialEnabled?: boolean;
    trialDays?: number;
    paymentInstructions?: string;
  },
): SubscriptionSettingsView {
  const row = updateSubscriptionSettingsRow({
    ...body,
    updatedBy: admin.username,
  });
  invalidateSettingsCache();
  notifySubscriptionSettingsChanged();
  addLog(
    'SUBSCRIPTION',
    'SETTINGS',
    `Admin ${admin.username} updated subscription settings (enabled=${row.enabled}, price=${centsToUsdDisplay(row.monthlyPriceCents)})`,
  );
  return getSubscriptionSettingsView();
}

export function createPaymentMethodEntry(
  admin: SessionUser,
  body: {
    name: string;
    currency: string;
    network: string;
    walletAddress: string;
    enabled?: boolean;
    sortOrder?: number;
  },
): PaymentMethodRow {
  const row = insertPaymentMethod({
    name: body.name,
    currency: body.currency.toUpperCase(),
    network: body.network.toUpperCase(),
    walletAddress: body.walletAddress,
    enabled: body.enabled ?? true,
    sortOrder: body.sortOrder ?? 0,
  });
  addLog('SUBSCRIPTION', 'SETTINGS', `Admin ${admin.username} added payment method ${row.name} (${row.network})`);
  return row;
}

export function updatePaymentMethodEntry(
  admin: SessionUser,
  id: number,
  body: {
    name?: string;
    currency?: string;
    network?: string;
    walletAddress?: string;
    enabled?: boolean;
    sortOrder?: number;
  },
): PaymentMethodRow {
  const values: Record<string, unknown> = { ...body };
  if (body.currency) values.currency = body.currency.toUpperCase();
  if (body.network) values.network = body.network.toUpperCase();
  const row = updatePaymentMethod(id, values);
  if (!row) throw new HttpError(404, 'Payment method not found');
  addLog('SUBSCRIPTION', 'SETTINGS', `Admin ${admin.username} updated payment method ${row.name}`);
  return row;
}

export function deletePaymentMethodEntry(admin: SessionUser, id: number): void {
  const method = getPaymentMethodById(id);
  if (!method) throw new HttpError(404, 'Payment method not found');
  if (!deletePaymentMethod(id)) throw new HttpError(404, 'Payment method not found');
  addLog('SUBSCRIPTION', 'SETTINGS', `Admin ${admin.username} removed payment method ${method.name}`);
}

export interface UserSubscriptionSummary {
  userId: string;
  status: SubscriptionStatus;
  statusLabel: string;
  exempt: boolean;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  daysRemaining: number | null;
}

export interface UserSubscriptionAdminView extends UserSubscriptionSummary {
  pendingRequestId: number | null;
}

function daysRemainingOf(sub: SubscriptionRow): number | null {
  const now = Date.now();
  if (sub.periodEnd && sub.periodEnd.getTime() > now) {
    return Math.max(1, Math.ceil((sub.periodEnd.getTime() - now) / 86_400_000));
  }
  if (sub.trialExpiresAt && sub.trialExpiresAt.getTime() > now) {
    return Math.max(0, Math.ceil((sub.trialExpiresAt.getTime() - now) / 86_400_000));
  }
  return null;
}

function summarize(sub: SubscriptionRow | undefined, userId: string): UserSubscriptionSummary {
  if (!sub) {
    return {
      userId,
      status: 'none',
      statusLabel: STATUS_LABELS.none,
      exempt: false,
      trialStartedAt: null,
      trialExpiresAt: null,
      periodStart: null,
      periodEnd: null,
      daysRemaining: null,
    };
  }
  const status = sub.exempt
    ? 'active'
    : deriveStatus(sub, getPendingPaymentRequestByUser(userId), getLatestPaymentRequestByUser(userId));
  return {
    userId,
    status,
    statusLabel: sub.exempt ? 'Exempt' : STATUS_LABELS[status],
    exempt: !!sub.exempt,
    trialStartedAt: sub.trialStartedAt ? sub.trialStartedAt.toISOString() : null,
    trialExpiresAt: sub.trialExpiresAt ? sub.trialExpiresAt.toISOString() : null,
    periodStart: sub.periodStart ? sub.periodStart.toISOString() : null,
    periodEnd: sub.periodEnd ? sub.periodEnd.toISOString() : null,
    daysRemaining: daysRemainingOf(sub),
  };
}

export function getUserSubscriptionSummary(userId: string): UserSubscriptionSummary {
  if (!isSubscriptionEnabled()) {
    return {
      userId,
      status: 'none',
      statusLabel: 'Disabled',
      exempt: false,
      trialStartedAt: null,
      trialExpiresAt: null,
      periodStart: null,
      periodEnd: null,
      daysRemaining: null,
    };
  }
  return summarize(getSubscriptionByUserId(userId), userId);
}

export function getUserSubscriptionAdminView(userId: string): UserSubscriptionAdminView {
  const sub = getOrCreateSubscriptionRow(userId);
  const pending = getPendingPaymentRequestByUser(userId);
  return { ...summarize(sub, userId), pendingRequestId: pending?.id ?? null };
}

export function grantUserSubscriptionDays(admin: SessionUser, userId: string, days: number): UserSubscriptionAdminView {
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw new HttpError(400, 'Days must be an integer between 1 and 3650');
  }
  const existing = getUserByIdOrThrow(userId);
  if (existing.role === 'admin') {
    throw new HttpError(400, 'Admin accounts always have full access; nothing to grant');
  }
  const sub = getOrCreateSubscriptionRow(userId);
  const now = new Date();
  const currentEnd =
    sub.periodEnd && sub.periodEnd.getTime() > now.getTime() ? sub.periodEnd.getTime() : now.getTime();
  const newEnd = new Date(currentEnd + days * 86_400_000);
  const periodStart = sub.periodStart && sub.periodEnd && sub.periodEnd.getTime() > now.getTime()
    ? sub.periodStart
    : now;
  updateSubscription(userId, { periodStart, periodEnd: newEnd });
  createUserNotification(userId, 'Subscription extended', `Extended by ${days} day(s) by ${admin.username}, until ${newEnd.toISOString().slice(0, 10)}.`);
  addLog('SUBSCRIPTION', 'GRANT', `Admin ${admin.username} granted ${days} day(s) to user ${existing.username} (until ${newEnd.toISOString().slice(0, 10)})`);
  notifyUserSubscriptionChanged(userId);
  return getUserSubscriptionAdminView(userId);
}

export function revokeUserSubscription(admin: SessionUser, userId: string): UserSubscriptionAdminView {
  const existing = getUserByIdOrThrow(userId);
  if (existing.role === 'admin') {
    throw new HttpError(400, 'Admin accounts always have full access; nothing to revoke');
  }
  getOrCreateSubscriptionRow(userId);
  const past = new Date(Date.now() - 1000);
  updateSubscription(userId, { periodEnd: past, trialStartedAt: past, trialExpiresAt: past, exempt: false });
  createUserNotification(userId, 'Subscription revoked', `Revoked by ${admin.username}.`);
  addLog('SUBSCRIPTION', 'REVOKE', `Admin ${admin.username} revoked the subscription of user ${existing.username}`);
  notifyUserSubscriptionChanged(userId);
  return getUserSubscriptionAdminView(userId);
}

export function resetUserTrial(admin: SessionUser, userId: string): UserSubscriptionAdminView {
  const existing = getUserByIdOrThrow(userId);
  if (existing.role === 'admin') {
    throw new HttpError(400, 'Admin accounts always have full access; no trial to reset');
  }
  getOrCreateSubscriptionRow(userId);
  updateSubscription(userId, { trialStartedAt: null, trialExpiresAt: null });
  addLog('SUBSCRIPTION', 'TRIAL_RESET', `Admin ${admin.username} reset the trial of user ${existing.username}`);
  notifyUserSubscriptionChanged(userId);
  return getUserSubscriptionAdminView(userId);
}

export function setUserExemption(admin: SessionUser, userId: string, exempt: boolean): UserSubscriptionAdminView {
  const existing = getUserByIdOrThrow(userId);
  if (existing.role === 'admin') {
    throw new HttpError(400, 'Admin accounts always have full access; no exemption needed');
  }
  getOrCreateSubscriptionRow(userId);
  updateSubscription(userId, { exempt });
  createUserNotification(
    userId,
    exempt ? 'Subscription exemption granted' : 'Subscription exemption removed',
    exempt ? `Granted by ${admin.username}.` : `Removed by ${admin.username}.`,
  );
  addLog(
    'SUBSCRIPTION',
    'EXEMPT',
    `Admin ${admin.username} ${exempt ? 'enabled' : 'removed'} subscription exemption for user ${existing.username}`,
  );
  notifyUserSubscriptionChanged(userId);
  return getUserSubscriptionAdminView(userId);
}

function notifyUserSubscriptionChanged(_userId: string): void {
  notifySubscriptionSettingsChanged();
}

function getUserByIdOrThrow(userId: string) {
  const d = getDb();
  const row = d
    .select({ id: userTable.id, username: userTable.username, role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .get();
  if (!row) throw new HttpError(404, 'User not found');
  return row;
}

export { toRequestView };
