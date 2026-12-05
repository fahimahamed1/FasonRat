import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { validateBody, routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import {
  getConfigHandler,
  setConfigHandler,
  getDeviceSecretHandler,
  setDeviceSecretHandler,
  regenerateDeviceSecretHandler,
} from './settings-controller.js';
import { setConfigSchema, setDeviceSecretSchema } from './settings-dto.js';

export async function settingsRoutes(app: FastifyInstance) {
  app.get(
    '/api/config',
    {
      schema: routeSchema({
        tags: ['settings'],
        summary: 'Get server configuration (admin sees full, user sees partial)',
      }),
      preHandler: [app.auth, requirePermission('settings:view')],
    },
    wrap(getConfigHandler),
  );

  app.post(
    '/api/config',
    {
      schema: routeSchema({
        body: setConfigSchema,
        tags: ['settings'],
        summary: 'Update a configuration key',
      }),
      preHandler: [app.auth, requirePermission('settings:edit'), validateBody(setConfigSchema)],
    },
    wrap(setConfigHandler),
  );

  const secretAuth = [app.auth];

  app.get(
    '/api/config/device-secret',
    {
      schema: routeSchema({ tags: ['settings'], summary: "Get the current user's device secret" }),
      preHandler: secretAuth,
    },
    wrap(getDeviceSecretHandler),
  );

  app.post(
    '/api/config/device-secret',
    {
      schema: routeSchema({
        body: setDeviceSecretSchema,
        tags: ['settings'],
        summary: "Set the current user's device secret",
      }),
      preHandler: [...secretAuth, validateBody(setDeviceSecretSchema)],
    },
    wrap(setDeviceSecretHandler),
  );

  app.post(
    '/api/config/device-secret/regenerate',
    {
      schema: routeSchema({ tags: ['settings'], summary: "Regenerate the current user's device secret" }),
      preHandler: secretAuth,
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    },
    wrap(regenerateDeviceSecretHandler),
  );
}
