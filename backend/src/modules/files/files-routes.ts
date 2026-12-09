import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission, deviceTokenGuard } from '../../core/auth/index.js';
import { downloadFile, pushFile, snapshot } from './files-controller.js';
import { deviceUpload } from '../../core/socket/transport/http/device-upload.js';
import { downloadFileForDevice } from '../../core/socket/transport/http/device-download.js';
import { pushFileQuerySchema, snapshotQuerySchema } from './files-dto.js';

export async function fileRoutes(app: FastifyInstance) {
  app.post(
    '/api/files/push',
    {
      schema: routeSchema({
        tags: ['files'],
        summary: 'Push a file to a device',
        description:
          'Uploads a multipart file field, stores it and sends a files/upload command so the device downloads it to the given destination path.',
        querystring: pushFileQuerySchema,
      }),
      preHandler: [app.auth, requirePermission('device:files')],
    },
    wrap(pushFile),
  );

  app.post(
    '/api/files/snapshot',
    {
      schema: routeSchema({
        tags: ['files'],
        summary: 'Save a camera snapshot frame',
        description:
          'Stores a multipart image frame received from a device camera stream and registers it as a photo file.',
        querystring: snapshotQuerySchema,
      }),
      preHandler: [app.auth, requirePermission('device:camera')],
    },
    wrap(snapshot),
  );

  app.post(
    '/api/files/device-upload',
    {
      schema: routeSchema({
        tags: ['transfer'],
        summary: 'Device file upload',
        description:
          'Endpoint used by devices with a device token to upload files. Multipart fields: file plus command-specific metadata fields.',
      }),
      preHandler: [deviceTokenGuard],
      config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
    },
    wrap(deviceUpload),
  );

  app.get(
    '/api/files/:type/:id/:fileId',
    {
      schema: routeSchema({
        tags: ['files'],
        summary: 'Download a stored file',
        description:
          'Streams a stored file of a client. Valid types: photos, recordings, downloads, uploads, videos. Supports range requests and ETag caching.',
      }),
      preHandler: [app.auth, requirePermission('files:download')],
    },
    wrap(downloadFile),
  );

  app.get(
    '/api/files/device/uploads/:clientId/:fileId',
    {
      schema: routeSchema({
        tags: ['transfer'],
        summary: 'Device downloads a pushed file',
        description: 'Endpoint used by devices with a device token to download files that were pushed to them.',
      }),
      preHandler: [deviceTokenGuard],
    },
    wrap(downloadFileForDevice),
  );
}
