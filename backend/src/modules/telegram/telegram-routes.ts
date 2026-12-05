import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission, getRequestUser } from '../../core/auth/index.js';
import {
  getStatusHandler,
  getTokenHandler,
  listMyLinksHandler,
  listAllLinksHandler,
  unlinkHandler,
  setPushHandler,
} from './telegram-controller.js';
import { unlinkSchema, pushToggleSchema } from './telegram-dto.js';

export async function telegramRoutes(app: FastifyInstance) {
  app.get(
    '/api/telegram/status',
    {
      schema: routeSchema({ tags: ['telegram'], summary: 'Telegram bot status (admin)' }),
      preHandler: [app.auth, requirePermission('settings:view')],
    },
    wrap(async (request) => {
      void getRequestUser(request);
      return { success: true, data: getStatusHandler() };
    }),
  );

  app.get(
    '/api/telegram/token',
    {
      schema: routeSchema({ tags: ['telegram'], summary: 'Telegram bot token (admin)' }),
      preHandler: [app.auth, requirePermission('settings:view')],
    },
    wrap(async (request) => {
      void getRequestUser(request);
      return { success: true, data: getTokenHandler() };
    }),
  );

  app.get(
    '/api/telegram/links',
    {
      schema: routeSchema({ tags: ['telegram'], summary: 'Telegram chats linked to the current user' }),
      preHandler: [app.auth],
    },
    wrap(async (request) => {
      return { success: true, data: listMyLinksHandler(getRequestUser(request)) };
    }),
  );

  app.get(
    '/api/telegram/links/all',
    {
      schema: routeSchema({ tags: ['telegram'], summary: 'All Telegram links (admin)' }),
      preHandler: [app.auth, requirePermission('settings:view')],
    },
    wrap(async (request) => {
      return { success: true, data: listAllLinksHandler(getRequestUser(request)) };
    }),
  );

  app.post(
    '/api/telegram/unlink',
    {
      schema: routeSchema({ body: unlinkSchema, tags: ['telegram'], summary: 'Remove a Telegram link' }),
      preHandler: [app.auth, validateBody(unlinkSchema)],
    },
    wrap(async (request, reply) => {
      void reply;
      const { id } = request.body as { id: string };
      return { success: true, data: unlinkHandler(getRequestUser(request), id) };
    }),
  );

  app.post(
    '/api/telegram/push',
    {
      schema: routeSchema({
        body: pushToggleSchema,
        tags: ['telegram'],
        summary: 'Toggle push notifications for your linked chats',
      }),
      preHandler: [app.auth, validateBody(pushToggleSchema)],
    },
    wrap(async (request) => {
      const { enabled } = request.body as { enabled: boolean };
      return { success: true, data: setPushHandler(getRequestUser(request), enabled) };
    }),
  );
}
