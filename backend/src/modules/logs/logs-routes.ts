import type { FastifyInstance } from 'fastify';
import { requirePermission } from '../../core/auth/index.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { getLogsHandler, getLogStatsHandler, clearLogsHandler } from './logs-controller.js';

export async function logsRoutes(app: FastifyInstance) {
  app.get(
    '/api/logs',
    {
      schema: routeSchema({
        tags: ['logs'],
        summary: 'List system logs (filterable by type, category, search)',
      }),
      preHandler: [app.auth, requirePermission('logs:view')],
    },
    getLogsHandler,
  );

  app.get(
    '/api/logs/stats',
    {
      schema: routeSchema({
        tags: ['logs'],
        summary: 'Get log statistics (counts by type, category, time)',
      }),
      preHandler: [app.auth, requirePermission('logs:view')],
    },
    getLogStatsHandler,
  );

  app.post(
    '/api/logs/clear',
    {
      schema: routeSchema({
        tags: ['logs'],
        summary: 'Clear all system logs',
      }),
      preHandler: [app.auth, requirePermission('logs:clear')],
    },
    clearLogsHandler,
  );
}
