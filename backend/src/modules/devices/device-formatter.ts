import type { clients as ClientsTable } from '../../db/schema/index.js';
import type { FormattedClient } from './device-types.js';

type ClientRow = typeof ClientsTable.$inferSelect;

export function formatClient(client: ClientRow): FormattedClient {
  return {
    id: client.id,
    ownerId: client.ownerId,
    ip: client.ip,
    country: client.country,
    city: client.city,
    timezone: client.timezone,
    deviceModel: client.deviceModel,
    deviceBrand: client.deviceBrand,
    deviceVersion: client.deviceVersion,
    online: !!client.online,
    firstSeen: client.firstSeen instanceof Date ? client.firstSeen.toISOString() : String(client.firstSeen),
    lastSeen: client.lastSeen instanceof Date ? client.lastSeen.toISOString() : String(client.lastSeen),
    reconnectCount: client.reconnectCount,
    visibilityHidden: !!client.visibilityHidden,
    cameraPermission: !!client.cameraPermission,
    currentPath: client.currentPath,
    gpsInterval: client.gpsInterval,
  };
}
