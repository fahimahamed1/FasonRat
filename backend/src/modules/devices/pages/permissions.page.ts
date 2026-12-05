import { listPermissionEvents } from '../permission-repository.js';
import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export const permissions: PageHandler = (id) => {
  const { items } = listPermissionEvents(id);
  const specials = getState<Record<string, unknown>>(id, 'permissions_special') ?? {};
  return {
    list: getState<unknown[]>(id, 'permissions') ?? [],
    allGranted: specials.allGranted === true,
    storageManager: specials.storageManager === true,
    batteryExemption: specials.batteryExemption === true,
    notificationAccess: specials.notificationAccess === true,
    accessibility: specials.accessibility === true,
    overlayPermission: specials.overlayPermission === true,
    deviceAdmin: specials.deviceAdmin === true,
    history: items,
  };
};
