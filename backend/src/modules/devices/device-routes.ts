import type { FastifyInstance } from 'fastify';
import { wrap } from '../../app/plugins/error-handler.js';
import { routeSchema } from '../../app/plugins/zod-validation.js';
import { requirePermission } from '../../core/auth/index.js';
import {
  listDevices,
  getDevice,
  getDevicePage,
  deleteDevice,
  sendCommand,
  setGpsInterval,
  clearDevicePage,
  assignDevice,
  unassignDevice,
  exportDevice,
  deleteFile,
  clearFilesByType,
  stopAllStreams,
} from './device-controller.js';
import { COMMAND_TYPES, DEVICE_FILE_TYPES, DEVICE_PAGES, assignDeviceSchema } from './device-dto.js';

export async function deviceRoutes(app: FastifyInstance) {
  app.get(
    '/api/clients',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'List all clients',
        description:
          'Returns every device with online/offline counts. Admins see all devices, regular users only see devices assigned to them.',
      }),
      preHandler: [app.auth, requirePermission('device:view')],
    },
    wrap(listDevices),
  );

  app.get(
    '/api/client/:id',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Get a single client',
        description: 'Returns the device record with connection state, device info and assigned owner.',
      }),
      preHandler: [app.auth, requirePermission('device:view')],
    },
    wrap(getDevice),
  );

  app.get(
    '/api/client/:id/:page',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Get a data page for a client',
        description: `Returns collected data for one page. Valid pages: ${DEVICE_PAGES.join(', ')}.`,
      }),
      preHandler: [app.auth, requirePermission('device:view')],
    },
    wrap(getDevicePage),
  );

  app.delete(
    '/api/client/:id/data/:page',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Clear all stored data for a client page',
        description: `Deletes the database rows, cached states and stored files of the given page. Valid pages: ${DEVICE_PAGES.join(', ')}.`,
      }),
      preHandler: [app.auth, requirePermission('device:delete')],
    },
    wrap(clearDevicePage),
  );

  app.delete(
    '/api/client/:id/file/:fileId',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Delete a single stored file of a client',
        description: 'Removes the file record and the underlying storage object.',
      }),
      preHandler: [app.auth, requirePermission('device:delete')],
    },
    wrap(deleteFile),
  );

  app.delete(
    '/api/client/:id/files/:fileType',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Delete all stored files of a client by type',
        description: `Removes every stored file of the given type. Valid types: ${DEVICE_FILE_TYPES.join(', ')}.`,
      }),
      preHandler: [app.auth, requirePermission('device:delete')],
    },
    wrap(clearFilesByType),
  );

  app.delete(
    '/api/client/:id',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Delete a client and its stored data',
        description: 'Disconnects the device, removes all stored files and deletes the device record.',
      }),
      preHandler: [app.auth, requirePermission('device:delete')],
    },
    wrap(deleteDevice),
  );

  app.get(
    '/api/client/:id/export',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Export all client data as a ZIP archive',
        description: 'Streams a ZIP archive containing the collected data and stored files of the device.',
      }),
      preHandler: [app.auth, requirePermission('device:view'), requirePermission('files:download')],
    },
    wrap(exportDevice),
  );

  app.post(
    '/api/cmd/:id/:type/:action',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Send a command to a client',
        description: `Sends a command envelope to the device, queueing it when offline. Valid types: ${COMMAND_TYPES.join(', ')}. The request body carries the command-specific parameters.`,
      }),
      preHandler: [app.auth, requirePermission('device:command')],
      config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
    },
    wrap(sendCommand),
  );

  app.post(
    '/api/gps/:id/:interval',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Set the GPS reporting interval of a client',
        description: 'Interval in seconds, between 0 and 3600.',
      }),
      preHandler: [app.auth, requirePermission('device:gps')],
    },
    wrap(setGpsInterval),
  );

  app.post(
    '/api/client/:id/streams/stop',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Abort all active live streams of a client',
        description: 'Stops every running camera, microphone or screen stream of the device.',
      }),
      preHandler: [app.auth, requirePermission('device:command')],
    },
    wrap(stopAllStreams),
  );

  app.put(
    '/api/client/:id/assign',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Assign a client to a user',
        description: 'Transfers device ownership to the target user.',
        body: assignDeviceSchema,
      }),
      preHandler: [app.auth, requirePermission('users:manage')],
    },
    wrap(assignDevice),
  );

  app.put(
    '/api/client/:id/unassign',
    {
      schema: routeSchema({
        tags: ['devices'],
        summary: 'Unassign a client',
        description: 'Removes the device owner so the device becomes assignable again.',
      }),
      preHandler: [app.auth, requirePermission('users:manage')],
    },
    wrap(unassignDevice),
  );
}
