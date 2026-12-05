import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, validateParams, validateQuery, routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import {
  listRequestsHandler,
  getRequestHandler,
  approveHandler,
  rejectHandler,
  screenshotHandler,
} from './payments-controller.js';
import {
  listPaymentRequestsQuerySchema,
  paymentRequestIdSchema,
  approvePaymentSchema,
  rejectPaymentSchema,
} from '../subscription/subscription-dto.js';

export async function paymentsRoutes(app: FastifyInstance) {
  const manage = [app.auth, requirePermission('payments:manage')];

  app.get(
    '/api/payments/requests',
    {
      schema: routeSchema({
        querystring: listPaymentRequestsQuerySchema,
        tags: ['payments'],
        summary: 'List all payment requests (admin; filter by status, search by user or TXID)',
      }),
      preHandler: [...manage, validateQuery(listPaymentRequestsQuerySchema)],
    },
    wrap(listRequestsHandler),
  );

  app.get(
    '/api/payments/requests/:id',
    {
      schema: routeSchema({
        params: paymentRequestIdSchema,
        tags: ['payments'],
        summary: 'Get one payment request with submitter username (admin)',
      }),
      preHandler: [...manage, validateParams(paymentRequestIdSchema)],
    },
    wrap(getRequestHandler),
  );

  app.get(
    '/api/payments/requests/:id/screenshot',
    {
      schema: routeSchema({
        params: paymentRequestIdSchema,
        tags: ['payments'],
        summary: 'Stream the attached payment screenshot (admin)',
      }),
      preHandler: [...manage, validateParams(paymentRequestIdSchema)],
    },
    wrap(screenshotHandler),
  );

  app.post(
    '/api/payments/requests/:id/approve',
    {
      schema: routeSchema({
        params: paymentRequestIdSchema,
        body: approvePaymentSchema,
        tags: ['payments'],
        summary: 'Approve a pending payment request (activates/extends the subscription)',
        description:
          'Marks the request approved, records the reviewing admin, activates or extends the subscription by the plan duration and notifies the user. Rejects double-approval with 409.',
      }),
      preHandler: [...manage, validateParams(paymentRequestIdSchema), validateBody(approvePaymentSchema)],
    },
    wrap(approveHandler),
  );

  app.post(
    '/api/payments/requests/:id/reject',
    {
      schema: routeSchema({
        params: paymentRequestIdSchema,
        body: rejectPaymentSchema,
        tags: ['payments'],
        summary: 'Reject a pending payment request with a reason (user may resubmit)',
      }),
      preHandler: [...manage, validateParams(paymentRequestIdSchema), validateBody(rejectPaymentSchema)],
    },
    wrap(rejectHandler),
  );
}
