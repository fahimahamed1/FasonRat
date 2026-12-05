import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, routeSchema } from '../../app/plugins/zod-validation.js';
import { getSetupStatus, completeSetupHandler } from './setup-controller.js';
import { completeSetupSchema } from './setup-dto.js';

export async function setupRoutes(app: FastifyInstance) {
  app.get(
    '/api/setup/status',
    {
      schema: routeSchema({
        tags: ['setup'],
        summary: 'Check if initial setup is complete',
      }),
    },
    wrap(getSetupStatus),
  );

  app.post(
    '/api/setup/complete',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 hour' },
      },
      schema: routeSchema({
        body: completeSetupSchema,
        tags: ['setup'],
        summary: 'Complete initial setup (create admin account + device secret)',
      }),
      preHandler: [validateBody(completeSetupSchema)],
    },
    wrap(completeSetupHandler),
  );
}
