import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { checkForUpdates, type UpdateCheckResult } from './update-service.js';

const forceQuerySchema = z.object({
  force: z.enum(['true', '1']).optional(),
});

export async function updateRoutes(app: FastifyInstance) {
  app.get(
    '/api/update/check',
    {
      schema: routeSchema({
        tags: ['update'],
        summary: 'Check for software updates from GitHub releases',
        querystring: forceQuerySchema,
      }),
      preHandler: [app.auth],
    },
    getUpdateCheck,
  );
}

async function getUpdateCheck(request: FastifyRequest, reply: FastifyReply) {
  const query = forceQuerySchema.safeParse(request.query);
  const force = query.success && !!query.data.force;
  try {
    const data: UpdateCheckResult = await checkForUpdates(force);
    return { success: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to check for updates';
    return reply.code(503).send({ success: false, error: message });
  }
}
