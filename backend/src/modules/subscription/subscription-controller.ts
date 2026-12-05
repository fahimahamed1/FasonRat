import type { FastifyRequest, FastifyReply } from 'fastify';
import { HttpError } from '../../shared/errors/index.js';
import { getRequestUser } from '../../core/auth/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import {
  getSubscriptionPlan,
  submitPaymentRequest,
  getSubscriptionSettingsView,
  updateSubscriptionSettings,
  createPaymentMethodEntry,
  updatePaymentMethodEntry,
  deletePaymentMethodEntry,
  getUserSubscriptionAdminView,
  grantUserSubscriptionDays,
  revokeUserSubscription,
  resetUserTrial,
  setUserExemption,
} from './subscription-service.js';
import { subscribeFormSchema } from './subscription-dto.js';
import { maxScreenshotBytes } from './subscription-storage.js';

export async function getPlanHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  if (user.role === 'admin') {
    throw new HttpError(403, 'Subscriptions apply to users only; admin accounts always have full access');
  }
  const data = getSubscriptionPlan(user.userId);
  return { success: true, data };
}

export async function subscribeHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  if (user.role === 'admin') {
    throw new HttpError(403, 'Subscriptions apply to users only; admin accounts always have full access');
  }

  let methodId = '';
  let txid = '';
  let amount = '';
  let screenshot: { buffer: Buffer; filename: string; mimeType: string } | null = null;

  try {
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file') {
        if (part.fieldname !== 'screenshot') continue;
        if (screenshot) throw new HttpError(400, 'Only one screenshot is allowed');
        const buffer = await part.toBuffer();
        if (buffer.length > maxScreenshotBytes()) {
          throw new HttpError(400, 'Screenshot exceeds the 5 MB limit');
        }
        screenshot = {
          buffer,
          filename: part.filename || 'screenshot',
          mimeType: part.mimetype || 'application/octet-stream',
        };
      } else {
        const value = String((part as { value?: unknown }).value ?? '');
        if (part.fieldname === 'methodId') methodId = value;
        else if (part.fieldname === 'txid') txid = value;
        else if (part.fieldname === 'amount') amount = value;
      }
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, `Failed to parse submission: ${errMsg(err)}`);
  }

  const parsed = subscribeFormSchema.safeParse({ methodId, txid, amount });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid submission');
  }

  const data = submitPaymentRequest(user.userId, user.username, parsed.data, screenshot);
  log.info(`Subscription: user ${user.username} submitted payment request #${data.id}`);
  return { success: true, data };
}

export async function getSettingsHandler(request: FastifyRequest, _reply: FastifyReply) {
  getRequestUser(request);
  const data = getSubscriptionSettingsView();
  return { success: true, data };
}

export async function updateSettingsHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const body = (request.body || {}) as Record<string, unknown>;
  const data = updateSubscriptionSettings(user, body);
  return { success: true, data };
}

export async function listPaymentMethodsHandler(request: FastifyRequest, _reply: FastifyReply) {
  getRequestUser(request);
  const view = getSubscriptionSettingsView();
  return { success: true, data: view.paymentMethods };
}

export async function createPaymentMethodHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const data = createPaymentMethodEntry(user, request.body as never);
  return { success: true, data };
}

export async function updatePaymentMethodHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { id } = request.params as { id: string };
  const data = updatePaymentMethodEntry(user, Number(id), request.body as never);
  return { success: true, data };
}

export async function deletePaymentMethodHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { id } = request.params as { id: string };
  deletePaymentMethodEntry(user, Number(id));
  return { success: true };
}

export async function getUserSubscriptionHandler(request: FastifyRequest, _reply: FastifyReply) {
  getRequestUser(request);
  const { userId } = request.params as { userId: string };
  const data = getUserSubscriptionAdminView(userId);
  return { success: true, data };
}

export async function grantSubscriptionHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { userId } = request.params as { userId: string };
  const body = (request.body || {}) as { days?: number };
  const data = grantUserSubscriptionDays(user, userId, Number(body.days));
  return { success: true, data };
}

export async function revokeSubscriptionHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { userId } = request.params as { userId: string };
  const data = revokeUserSubscription(user, userId);
  return { success: true, data };
}

export async function resetTrialHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { userId } = request.params as { userId: string };
  const data = resetUserTrial(user, userId);
  return { success: true, data };
}

export async function setExemptionHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { userId } = request.params as { userId: string };
  const body = (request.body || {}) as { exempt?: boolean };
  const data = setUserExemption(user, userId, body.exempt === true);
  return { success: true, data };
}
