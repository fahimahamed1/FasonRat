import fs from 'node:fs';
import { HttpError } from '../../shared/errors/index.js';
import { withTransaction } from '../../db/client.js';
import { addLog } from '../../shared/audit/index.js';
import type { FastifyReply } from 'fastify';
import type { SessionUser } from '../../shared/types/index.js';
import { createUserNotification } from '../notifications/notifications-service.js';
import { isSubscriptionEnabled } from '../subscription/subscription-service.js';
import { screenshotExists } from '../subscription/subscription-storage.js';
import {
  getPaymentRequestById,
  getPaymentRequestWithUser,
  listPaymentRequestsAdmin,
  updatePaymentRequest,
  createSubscription,
  updateSubscription,
  getSubscriptionByUserId,
  type AdminPaymentRequestRow,
} from '../subscription/subscription-repository.js';

export interface AdminPaymentRequestView {
  id: number;
  userId: string;
  username: string | null;
  methodId: number | null;
  methodName: string;
  currency: string;
  network: string;
  amount: string;
  txid: string;
  hasScreenshot: boolean;
  periodDays: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

function toAdminView(row: AdminPaymentRequestRow): AdminPaymentRequestView {
  return {
    id: row.id,
    userId: row.userId,
    username: row.username ?? null,
    methodId: row.methodId ?? null,
    methodName: row.methodName,
    currency: row.currency,
    network: row.network,
    amount: row.amount,
    txid: row.txid,
    hasScreenshot: !!row.screenshotPath,
    periodDays: row.periodDays,
    status: row.status,
    adminNote: row.adminNote ?? null,
    rejectReason: row.rejectReason ?? null,
    reviewedBy: row.reviewedBy ?? null,
    reviewedByName: row.reviewedByName ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function requireSystemEnabled(): void {
  if (!isSubscriptionEnabled()) {
    throw new HttpError(404, 'Subscription system is disabled', 'SUBSCRIPTION_DISABLED');
  }
}

// Read paths (list/detail/screenshot) stay available while the system is disabled so
// existing records remain viewable; only review actions (approve/reject) require it.

export function listPaymentRequests(filter: {
  status?: 'pending' | 'approved' | 'rejected';
  search?: string;
}): { requests: AdminPaymentRequestView[]; counts: { pending: number; approved: number; rejected: number } } {
  const rows = listPaymentRequestsAdmin(filter);
  const all = listPaymentRequestsAdmin({});
  return {
    requests: rows.map(toAdminView),
    counts: {
      pending: all.filter((r) => r.status === 'pending').length,
      approved: all.filter((r) => r.status === 'approved').length,
      rejected: all.filter((r) => r.status === 'rejected').length,
    },
  };
}

export function getPaymentRequestDetail(id: number): AdminPaymentRequestView {
  const row = getPaymentRequestWithUser(id);
  if (!row) throw new HttpError(404, 'Payment request not found');
  return toAdminView(row);
}

export function approvePaymentRequest(admin: SessionUser, id: number, adminNote?: string): AdminPaymentRequestView {
  requireSystemEnabled();
  const result = withTransaction(() => {
    const req = getPaymentRequestById(id);
    if (!req) throw new HttpError(404, 'Payment request not found');
    if (req.status !== 'pending') throw new HttpError(409, 'Payment request has already been reviewed');

    const now = new Date();
    const existing = getSubscriptionByUserId(req.userId);
    const currentEnd =
      existing?.periodEnd && existing.periodEnd.getTime() > now.getTime()
        ? existing.periodEnd.getTime()
        : now.getTime();
    const newEnd = new Date(currentEnd + req.periodDays * 86_400_000);
    if (!existing) createSubscription(req.userId);

    updatePaymentRequest(id, {
      status: 'approved',
      adminNote: adminNote?.trim() ? adminNote.trim() : null,
      reviewedBy: admin.userId,
      reviewedByName: admin.username,
      reviewedAt: now,
    });
    updateSubscription(req.userId, { periodStart: now, periodEnd: newEnd });
    createUserNotification(
      req.userId,
      'Payment approved',
      `Your payment was approved by ${admin.username}. Your subscription is active until ${newEnd.toISOString().slice(0, 10)}.`,
    );
    return { userId: req.userId, newEnd };
  });

  addLog(
    'SUBSCRIPTION',
    'APPROVE',
    `Admin ${admin.username} approved payment request #${id}; subscription extended to ${result.newEnd.toISOString().slice(0, 10)}`,
  );
  return getPaymentRequestDetail(id);
}

export function rejectPaymentRequest(admin: SessionUser, id: number, reason: string): AdminPaymentRequestView {
  requireSystemEnabled();
  withTransaction(() => {
    const req = getPaymentRequestById(id);
    if (!req) throw new HttpError(404, 'Payment request not found');
    if (req.status !== 'pending') throw new HttpError(409, 'Payment request has already been reviewed');

    updatePaymentRequest(id, {
      status: 'rejected',
      rejectReason: reason,
      reviewedBy: admin.userId,
      reviewedByName: admin.username,
      reviewedAt: new Date(),
    });
    createUserNotification(
      req.userId,
      'Payment rejected',
      `Your payment request was rejected by ${admin.username}: ${reason}. You can submit a new payment from the Plan page.`,
    );
  });

  addLog('SUBSCRIPTION', 'REJECT', `Admin ${admin.username} rejected payment request #${id} (${reason})`);
  return getPaymentRequestDetail(id);
}

export function servePaymentScreenshot(id: number, reply: FastifyReply): FastifyReply {
  const row = getPaymentRequestWithUser(id);
  if (!row) throw new HttpError(404, 'Payment request not found');
  if (!row.screenshotPath || !screenshotExists(row.screenshotPath)) {
    throw new HttpError(404, 'No screenshot attached to this payment request');
  }
  reply.header('Content-Type', row.screenshotMime || 'application/octet-stream');
  reply.header('Content-Disposition', 'inline');
  reply.header('Cache-Control', 'private, max-age=3600');
  return reply.send(fs.createReadStream(row.screenshotPath));
}
