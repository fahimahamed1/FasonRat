import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, validateParams, routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import {
  getPlanHandler,
  subscribeHandler,
  getSettingsHandler,
  updateSettingsHandler,
  listPaymentMethodsHandler,
  createPaymentMethodHandler,
  updatePaymentMethodHandler,
  deletePaymentMethodHandler,
  getUserSubscriptionHandler,
  grantSubscriptionHandler,
  revokeSubscriptionHandler,
  resetTrialHandler,
  setExemptionHandler,
} from './subscription-controller.js';
import {
  updateSubscriptionSettingsSchema,
  createPaymentMethodSchema,
  updatePaymentMethodSchema,
  paymentMethodIdSchema,
  userSubscriptionParamsSchema,
  grantSubscriptionSchema,
  setExemptionSchema,
} from './subscription-dto.js';

export async function subscriptionRoutes(app: FastifyInstance) {
  const manage = [app.auth, requirePermission('payments:manage')];

  app.get(
    '/api/subscription/plan',
    {
      schema: routeSchema({
        tags: ['subscription'],
        summary: "Get the current user's subscription plan view (404 when the system is disabled)",
      }),
      preHandler: [app.auth],
    },
    wrap(getPlanHandler),
  );

  app.post(
    '/api/subscription/subscribe',
    {
      schema: routeSchema({
        tags: ['subscription'],
        summary: 'Submit a manual crypto payment for review',
        description:
          'Multipart form: methodId (id of an enabled payment method), txid (transaction hash), amount (decimal string) and an optional screenshot file (PNG/JPEG/WebP, max 5 MB). Creates a pending request; never activates anything automatically.',
      }),
      config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
      preHandler: [app.auth],
    },
    wrap(subscribeHandler),
  );

  app.get(
    '/api/subscription/settings',
    {
      schema: routeSchema({
        tags: ['subscription'],
        summary: 'Get subscription settings and all payment methods (admin, always available)',
      }),
      preHandler: manage,
    },
    wrap(getSettingsHandler),
  );

  app.put(
    '/api/subscription/settings',
    {
      schema: routeSchema({
        body: updateSubscriptionSettingsSchema,
        tags: ['subscription'],
        summary: 'Update subscription settings (admin, applies immediately)',
      }),
      preHandler: [...manage, validateBody(updateSubscriptionSettingsSchema)],
    },
    wrap(updateSettingsHandler),
  );

  app.get(
    '/api/subscription/payment-methods',
    {
      schema: routeSchema({
        tags: ['subscription'],
        summary: 'List all payment methods incl. disabled (admin)',
      }),
      preHandler: manage,
    },
    wrap(listPaymentMethodsHandler),
  );

  app.post(
    '/api/subscription/payment-methods',
    {
      schema: routeSchema({
        body: createPaymentMethodSchema,
        tags: ['subscription'],
        summary: 'Create a payment method (admin)',
      }),
      preHandler: [...manage, validateBody(createPaymentMethodSchema)],
    },
    wrap(createPaymentMethodHandler),
  );

  app.put(
    '/api/subscription/payment-methods/:id',
    {
      schema: routeSchema({
        body: updatePaymentMethodSchema,
        params: paymentMethodIdSchema,
        tags: ['subscription'],
        summary: 'Update a payment method (admin)',
      }),
      preHandler: [...manage, validateParams(paymentMethodIdSchema), validateBody(updatePaymentMethodSchema)],
    },
    wrap(updatePaymentMethodHandler),
  );

  app.delete(
    '/api/subscription/payment-methods/:id',
    {
      schema: routeSchema({
        params: paymentMethodIdSchema,
        tags: ['subscription'],
        summary: 'Delete a payment method (admin)',
      }),
      preHandler: [...manage, validateParams(paymentMethodIdSchema)],
    },
    wrap(deletePaymentMethodHandler),
  );

  app.get(
    '/api/subscription/users/:userId',
    {
      schema: routeSchema({
        params: userSubscriptionParamsSchema,
        tags: ['subscription'],
        summary: "Get a user's subscription state",
      }),
      preHandler: [...manage, validateParams(userSubscriptionParamsSchema)],
    },
    wrap(getUserSubscriptionHandler),
  );

  app.post(
    '/api/subscription/users/:userId/grant',
    {
      schema: routeSchema({
        params: userSubscriptionParamsSchema,
        body: grantSubscriptionSchema,
        tags: ['subscription'],
        summary: 'Extend a user subscription by days',
      }),
      preHandler: [...manage, validateParams(userSubscriptionParamsSchema), validateBody(grantSubscriptionSchema)],
    },
    wrap(grantSubscriptionHandler),
  );

  app.post(
    '/api/subscription/users/:userId/revoke',
    {
      schema: routeSchema({
        params: userSubscriptionParamsSchema,
        tags: ['subscription'],
        summary: 'Revoke a user subscription',
      }),
      preHandler: [...manage, validateParams(userSubscriptionParamsSchema)],
    },
    wrap(revokeSubscriptionHandler),
  );

  app.post(
    '/api/subscription/users/:userId/trial-reset',
    {
      schema: routeSchema({
        params: userSubscriptionParamsSchema,
        tags: ['subscription'],
        summary: "Reset a user's trial",
      }),
      preHandler: [...manage, validateParams(userSubscriptionParamsSchema)],
    },
    wrap(resetTrialHandler),
  );

  app.put(
    '/api/subscription/users/:userId/exempt',
    {
      schema: routeSchema({
        params: userSubscriptionParamsSchema,
        body: setExemptionSchema,
        tags: ['subscription'],
        summary: 'Set subscription exemption for a user',
      }),
      preHandler: [...manage, validateParams(userSubscriptionParamsSchema), validateBody(setExemptionSchema)],
    },
    wrap(setExemptionHandler),
  );
}
