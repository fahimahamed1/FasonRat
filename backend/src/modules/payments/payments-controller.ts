import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import {
  listPaymentRequests,
  getPaymentRequestDetail,
  approvePaymentRequest,
  rejectPaymentRequest,
  servePaymentScreenshot,
} from './payments-service.js';

export async function listRequestsHandler(request: FastifyRequest, _reply: FastifyReply) {
  getRequestUser(request);
  const query = (request.query || {}) as { status?: 'pending' | 'approved' | 'rejected'; search?: string };
  const data = listPaymentRequests({ status: query.status, search: query.search });
  return { success: true, data };
}

export async function getRequestHandler(request: FastifyRequest, _reply: FastifyReply) {
  getRequestUser(request);
  const { id } = request.params as { id: string };
  const data = getPaymentRequestDetail(Number(id));
  return { success: true, data };
}

export async function approveHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { id } = request.params as { id: string };
  const { adminNote } = (request.body || {}) as { adminNote?: string };
  const data = approvePaymentRequest(user, Number(id), adminNote);
  return { success: true, data };
}

export async function rejectHandler(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const { id } = request.params as { id: string };
  const { reason } = (request.body || {}) as { reason?: string };
  const data = rejectPaymentRequest(user, Number(id), reason ?? '');
  return { success: true, data };
}

export async function screenshotHandler(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  return servePaymentScreenshot(Number(id), reply);
}
