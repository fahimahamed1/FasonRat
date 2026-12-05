import type { FastifyInstance } from 'fastify';
import { requirePermission } from '../../core/auth/index.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { getDashboard } from './dashboard-controller.js';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    '/api/dashboard',
    {
      schema: routeSchema({
        tags: ['dashboard'],
        summary: 'Get dashboard overview (online/offline clients + system stats)',
      }),
      preHandler: [app.auth, requirePermission('dashboard:view')],
    },
    getDashboard,
  );
}
