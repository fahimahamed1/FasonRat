import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import { getServerUrl, buildApk, getBuildStatusHandler, downloadApkHandler } from './builder-controller.js';

export async function builderRoutes(app: FastifyInstance) {
  const builderAccess = [app.auth, requirePermission('builder:access')];

  app.get(
    '/api/builder/server-url',
    {
      schema: routeSchema({
        tags: ['builder'],
        summary: 'Get the detected server URL for the APK builder form',
        description:
          'Returns the panel URL auto-detected from proxy headers, plus alternative URLs the operator can pick when building an APK.',
      }),
      preHandler: builderAccess,
    },
    wrap(getServerUrl),
  );

  app.post(
    '/api/builder/build',
    {
      schema: routeSchema({
        tags: ['builder'],
        summary: 'Build a customized APK',
        description:
          'Starts an APK build from the Android template. Multipart form fields: serverUrl, homePageUrl, appName, v1Enabled, v2Enabled, v3Enabled, v31Enabled, v1Alias, optional cap_<capability> toggles (false disables that engine feature) and the optional appIcon image file. The build runs asynchronously, poll /api/builder/status for progress.',
      }),
      preHandler: builderAccess,
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    wrap(buildApk),
  );

  app.get(
    '/api/builder/status',
    {
      schema: routeSchema({
        tags: ['builder'],
        summary: 'Get the current build status',
        description: 'Returns the state, progress and result (including build errors) of the running or last completed build.',
      }),
      preHandler: builderAccess,
    },
    wrap(getBuildStatusHandler),
  );

  app.get(
    '/api/builder/download',
    {
      schema: routeSchema({
        tags: ['builder'],
        summary: 'Download the built APK',
        description: 'Streams the APK produced by the last successful build.',
      }),
      preHandler: builderAccess,
    },
    wrap(downloadApkHandler),
  );
}
