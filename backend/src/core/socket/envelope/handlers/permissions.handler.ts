import type { CommandHandler } from '../dispatcher.js';
import { getState, setState } from '../../../../modules/devices/client-repository.js';
import { insertPermissionEvent } from '../../../../modules/devices/permission-repository.js';
import { addLog } from '../../../../shared/audit/index.js';

const SPECIAL_ACTIONS = [
  'request',
  'request_storage',
  'request_battery',
  'request_notif',
  'request_a11y',
  'request_overlay',
  'request_device_admin',
];

interface PermEntry {
  permission: string;
  granted: boolean;
}

interface PermChange {
  permission: string;
  from: boolean;
  to: boolean;
}

function diffPermissions(prev: PermEntry[], curr: PermEntry[]): PermChange[] {
  const prevMap = new Map(prev.map((p) => [p.permission, p.granted]));
  const currMap = new Map(curr.map((p) => [p.permission, p.granted]));
  const changes: PermChange[] = [];
  for (const perm of new Set([...prevMap.keys(), ...currMap.keys()])) {
    const from = prevMap.get(perm) ?? false;
    const to = currMap.get(perm) ?? false;
    if (from !== to) {
      changes.push({ permission: perm, from, to });
    }
  }
  return changes;
}

function summarizeChanges(changes: PermChange[]): string {
  const granted = changes.filter((c) => c.to).length;
  const revoked = changes.filter((c) => !c.to).length;
  const parts: string[] = [];
  if (granted > 0) parts.push(`+${granted} granted`);
  if (revoked > 0) parts.push(`-${revoked} revoked`);
  return parts.join(', ') || 'no changes';
}

function recordHistory(deviceId: string, changes: PermChange[]): void {
  if (changes.length === 0) return;
  insertPermissionEvent(deviceId, {
    summary: summarizeChanges(changes),
    changes,
    timestamp: new Date(),
  });
  addLog('DATA', 'PERMISSIONS', `Permission changes on ${deviceId}: ${summarizeChanges(changes)}`);
}

function getPermissions(deviceId: string): PermEntry[] {
  const list = getState<PermEntry[]>(deviceId, 'permissions');
  return Array.isArray(list) ? list : [];
}

export const permissions: CommandHandler = {
  type: 'permissions',
  async handle(req, _link, ctx) {
    const data = req.data ?? {};

    if (req.action === 'report') {
      const perms = Array.isArray(data.permissions) ? (data.permissions as PermEntry[]) : [];
      const prev = getPermissions(ctx.deviceId);
      const changes = diffPermissions(prev, perms);
      if (changes.length > 0) {
        recordHistory(ctx.deviceId, changes);
      }
      setState(ctx.deviceId, 'permissions', perms);
      const specials = {
        allGranted: data.allGranted === true,
        storageManager: data.storageManager === true,
        batteryExemption: data.batteryExemption === true,
        notificationAccess: data.notificationAccess === true,
        accessibility: data.accessibility === true,
        overlayPermission: data.overlayPermission === true,
        deviceAdmin: data.deviceAdmin === true,
      };
      setState(ctx.deviceId, 'permissions_special', specials);
      ctx.replyCommand(
        req.id ?? '',
        `${perms.length} permissions${changes.length > 0 ? ` (${changes.length} changed)` : ''}`,
      );
      ctx.broadcastTyped('permissions', 'report', {
        permissions: perms,
        ...specials,
        ...(changes.length > 0 ? { changes, changeSummary: summarizeChanges(changes) } : {}),
      });
      return;
    }

    if (req.action === 'check') {
      const perm = String(data.permission ?? '');
      const granted = data.granted === true;
      const list = getPermissions(ctx.deviceId);
      const idx = list.findIndex((p) => p.permission === perm);
      const prevGranted = idx >= 0 ? list[idx].granted : false;
      if (idx >= 0) list[idx].granted = granted;
      else list.push({ permission: perm, granted });
      setState(ctx.deviceId, 'permissions', list);
      if (prevGranted !== granted) {
        recordHistory(ctx.deviceId, [{ permission: perm, from: prevGranted, to: granted }]);
      }
      const allGranted = list.length > 0 && list.every((p) => p.granted === true);
      const specials = getState<Record<string, unknown>>(ctx.deviceId, 'permissions_special') ?? {};
      const updatedSpecials = {
        allGranted,
        storageManager: !!specials.storageManager,
        batteryExemption: !!specials.batteryExemption,
        notificationAccess: !!specials.notificationAccess,
        accessibility: !!specials.accessibility,
        overlayPermission: !!specials.overlayPermission,
        deviceAdmin: !!specials.deviceAdmin,
      };
      setState(ctx.deviceId, 'permissions_special', updatedSpecials);
      ctx.replyCommand(req.id ?? '', `${perm}: ${granted ? 'granted' : 'denied'}`);
      ctx.broadcastTyped('permissions', 'check', { permission: perm, granted, ...updatedSpecials });
      return;
    }

    if (SPECIAL_ACTIONS.includes(req.action ?? '')) {
      const ok = data.requested === true;
      const granted = typeof data.granted === 'boolean' ? data.granted : undefined;
      const type =
        req.action === 'request' ? 'app_settings' : String(data.type ?? req.action?.replace('request_', '') ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'PERMISSIONS',
        `${ok ? 'Requested' : 'Failed to request'} ${type} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? `Request opened: ${type}` : 'Request failed');
      const payload: Record<string, unknown> = { requested: ok, type, success: ok };
      if (granted !== undefined) payload.granted = granted;
      ctx.broadcastTyped('permissions', req.action ?? '', payload);
      return;
    }

    ctx.replyError(req.id ?? '', `Unknown permissions action: ${req.action}`);
    ctx.broadcastTyped('permissions', 'error', {
      error: `Unknown permissions action: ${req.action ?? ''}`,
      originalAction: req.action ?? null,
      ok: false,
    });
  },
};
