import type { FastifyInstance } from 'fastify';
import { requirePermission } from '../../core/auth/index.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { getStats, getTransportStats } from './stats-controller.js';

export async function statsRoutes(app: FastifyInstance) {
  app.get(
    '/api/stats',
    {
      schema: routeSchema({
        tags: ['stats'],
        summary: 'Get system statistics (clients, logs, memory, uptime)',
      }),
      preHandler: [app.auth, requirePermission('stats:view')],
    },
    getStats,
  );

  app.get(
    '/api/stats/transport',
    {
      schema: routeSchema({
        tags: ['stats'],
        summary: 'Get transport metrics (frames, bytes, transfers, commands)',
      }),
      preHandler: [app.auth, requirePermission('stats:view')],
    },
    getTransportStats,
  );
}
