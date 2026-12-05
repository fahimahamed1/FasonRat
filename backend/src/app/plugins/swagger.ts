import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { env } from '../../config/env.js';
import { APP_VERSION, PROJECT_CONFIG } from '../../config/index.js';

export async function registerSwagger(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'FasonRat API',
        description: 'REST API documentation for the FasonRat Android management suite',
        version: APP_VERSION,
        contact: {
          name: PROJECT_CONFIG.name,
          url: PROJECT_CONFIG.repoUrl,
        },
        license: {
          name: PROJECT_CONFIG.license,
          url: 'https://opensource.org/licenses/MIT',
        },
      },
      servers: [{ url: `http://localhost:${env.port}`, description: 'Local development' }],
      tags: [
        { name: 'auth', description: 'Authentication & session management' },
        { name: 'users', description: 'User management & permissions' },
        { name: 'devices', description: 'Device management & commands' },
        { name: 'dashboard', description: 'Dashboard overview' },
        { name: 'builder', description: 'APK builder' },
        { name: 'files', description: 'File download & push' },
        { name: 'logs', description: 'System logs' },
        { name: 'stats', description: 'Statistics & metrics' },
        { name: 'settings', description: 'Configuration' },
        { name: 'setup', description: 'Initial setup' },
        { name: 'health', description: 'Health & monitoring' },
        { name: 'transfer', description: 'Device HTTP transfers' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    hideUntagged: false,
  });

  await app.register(swaggerUi, {
    routePrefix: '/api/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
    uiHooks: {
      onRequest: function (_request, _reply, next) {
        next();
      },
      preHandler: function (_request, _reply, next) {
        next();
      },
    },
    staticCSP: true,
    transformStaticCSP: (header) => header,
  });
}

export function registerDocsEndpoints(app: FastifyInstance): void {
  app.get('/api/openapi.json', { schema: { hide: true } }, async () => {
    return app.swagger();
  });
}
