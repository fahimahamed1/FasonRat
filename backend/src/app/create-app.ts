import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { authMiddleware, deviceTokenGuard } from '../core/auth/index.js';
import registerPlugins from './plugins/http-plugin.js';
import securityHeaders from './plugins/security-headers.js';
import { registerSwagger, registerDocsEndpoints } from './plugins/swagger.js';
import { registerMetricsEndpoint } from './plugins/metrics-endpoint.js';
import { errorHandler } from './plugins/error-handler.js';
import { setupGuard } from './guards/setup-guard.js';
import { subscriptionGuard } from './guards/subscription-guard.js';
import { registerRoutes } from './registry.js';
import { log } from '../shared/logger/index.js';

const FRONTEND_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../frontend/dist');

const TRUST_PROXY = true;

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
    trustProxy: TRUST_PROXY,
    bodyLimit: 64 * 1024 * 1024,
  });

  app.setErrorHandler(errorHandler);
  await registerPlugins(app);
  await app.register(securityHeaders);
  await registerSwagger(app);

  app.decorate('auth', authMiddleware);
  app.decorate('deviceTokenGuard', deviceTokenGuard);
  app.addHook('onRequest', setupGuard);
  app.addHook('onRequest', subscriptionGuard);

  app.get(
    '/api/health',
    {
      schema: {
        tags: ['health'],
        summary: 'Health check',
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              uptime: { type: 'number' },
              timestamp: { type: 'string' },
            },
          },
        },
      },
    },
    async () => ({
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    }),
  );

  registerMetricsEndpoint(app);
  await registerRoutes(app);
  registerDocsEndpoints(app);

  if (fs.existsSync(FRONTEND_DIST)) {
    await app.register(fastifyStatic, {
      root: FRONTEND_DIST,
      prefix: '/',
      wildcard: false,
    });

    let indexHtml: string | null = null;
    try {
      indexHtml = fs.readFileSync(path.join(FRONTEND_DIST, 'index.html'), 'utf-8');
    } catch {
      log.warn('index.html not found');
    }

    app.setNotFoundHandler(async (request, reply) => {
      if (
        request.url.startsWith('/api') ||
        request.url.startsWith('/socket.io') ||
        request.url.startsWith('/metrics')
      ) {
        return reply.code(404).send({ success: false, error: 'Not found' });
      }
      if (indexHtml) return reply.type('text/html').send(indexHtml);
      reply.code(404).send({ success: false, error: 'Not found' });
    });
  }

  return app;
}
