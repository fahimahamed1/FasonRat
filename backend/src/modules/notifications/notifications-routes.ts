import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateParams, routeSchema } from '../../app/plugins/zod-validation.js';
import { listNotifications, markRead, markAllRead } from './notifications-controller.js';
import { notificationIdSchema } from './notifications-dto.js';

export async function notificationsRoutes(app: FastifyInstance) {
  const auth = [app.auth];

  app.get(
    '/api/notifications',
    {
      schema: routeSchema({
        tags: ['notifications'],
        summary: "List the current user's notifications (latest 50) with unread count",
      }),
      preHandler: auth,
    },
    wrap(listNotifications),
  );

  app.post(
    '/api/notifications/read-all',
    {
      schema: routeSchema({
        tags: ['notifications'],
        summary: 'Mark all of the current user notifications as read',
      }),
      preHandler: auth,
    },
    wrap(markAllRead),
  );

  app.post(
    '/api/notifications/:id/read',
    {
      schema: routeSchema({
        params: notificationIdSchema,
        tags: ['notifications'],
        summary: 'Mark one of the current user notifications as read',
      }),
      preHandler: [...auth, validateParams(notificationIdSchema)],
    },
    wrap(markRead),
  );
}
