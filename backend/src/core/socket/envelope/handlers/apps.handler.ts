import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log } from '../../../../shared/logger/index.js';

const MAX_APPS = 500;

export const apps: CommandHandler = {
  type: 'apps',
  async handle(req, _link, ctx) {
    const action = req.action;
    const data = req.data ?? {};

    if (action === 'list') {
      const raw = Array.isArray(data.apps) ? data.apps : [];
      const totalCount = Number(data.total ?? raw.length);
      const normalized = raw.slice(0, MAX_APPS).map(normalizeApp);
      if (totalCount > MAX_APPS) {
        log.warn(`Apps from ${ctx.deviceId} truncated to ${MAX_APPS} of ${totalCount}`);
      }
      setState(ctx.deviceId, 'apps', normalized);
      addLog('DATA', 'APPS', `Apps from ${ctx.deviceId} (${normalized.length})`);
      ctx.replyCommand(req.id ?? '', `${normalized.length} apps`);
      ctx.broadcastTyped('apps', 'list', { apps: normalized });
      return;
    }

    if (action === 'uninstall') {
      const ok = data.uninstalled === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Uninstalling' : 'Failed to uninstall'} ${packageName} from ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Uninstall started' : 'Uninstall failed');
      ctx.broadcastTyped('apps', 'uninstall', { packageName, uninstalled: ok, success: ok });
      return;
    }

    if (action === 'open') {
      const ok = data.opened === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Opened' : 'Failed to open'} ${packageName} from ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'App opened' : 'Open failed');
      ctx.broadcastTyped('apps', 'open', { packageName, opened: ok, success: ok });
      return;
    }

    if (action === 'details') {
      const ok = data.opened === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Opened details' : 'Failed to open details'} for ${packageName} from ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'App details opened' : 'Details failed');
      ctx.broadcastTyped('apps', 'details', { packageName, opened: ok, success: ok });
      return;
    }

    if (action === 'icon') {
      ctx.replyCommand(req.id ?? '', 'Icon requested');
      return;
    }

    if (action === 'permissions') {
      const packageName = String(data.packageName ?? '');
      addLog('DATA', 'APPS', `Permissions for ${packageName} from ${ctx.deviceId}`);
      ctx.replyCommand(req.id ?? '', 'Permissions retrieved');
      ctx.broadcastTyped('apps', 'permissions', {
        packageName,
        requested: Array.isArray(data.requested) ? data.requested : [],
        granted: Array.isArray(data.granted) ? data.granted : [],
      });
      return;
    }

    if (action === 'force_stop') {
      const ok = data.stopped === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Force-stopped' : 'Failed to force-stop'} ${packageName} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Force-stopped' : 'Force-stop failed');
      ctx.broadcastTyped('apps', 'force_stop', { packageName, stopped: ok, success: ok });
      return;
    }

    if (action === 'clear_cache') {
      const ok = data.cleared === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Cleared cache' : 'Failed to clear cache'} for ${packageName} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Cache cleared' : 'Clear cache failed');
      ctx.broadcastTyped('apps', 'clear_cache', { packageName, cleared: ok, success: ok });
      return;
    }

    if (action === 'clear_data') {
      const ok = data.cleared === true;
      const packageName = String(data.packageName ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'APPS',
        `${ok ? 'Cleared data' : 'Failed to clear data'} for ${packageName} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Data cleared' : 'Clear data failed');
      ctx.broadcastTyped('apps', 'clear_data', { packageName, cleared: ok, success: ok });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    if (env.action === 'installed' || env.action === 'removed' || env.action === 'changed') {
      const data = env.data ?? {};
      const packageName = String(data.packageName ?? '');
      addLog('DATA', 'APPS', `Package ${env.action}: ${packageName} on ${ctx.deviceId}`);
      ctx.broadcastTyped('apps', env.action, { packageName, ...data });
      return;
    }
  },
};

function normalizeApp(a: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: String(a.name ?? ''),
    packageName: String(a.packageName ?? ''),
    isSystem: a.isSystem === true,
  };
  if (a.versionName != null) out.versionName = String(a.versionName);
  if (a.versionCode != null) out.versionCode = Number(a.versionCode);
  if (a.enabled != null) out.enabled = a.enabled === true;
  if (a.targetSdkVersion != null) out.targetSdkVersion = Number(a.targetSdkVersion);
  if (a.size != null) out.size = Number(a.size);
  if (a.firstInstallTime != null) out.firstInstallTime = Number(a.firstInstallTime);
  if (a.lastUpdateTime != null) out.lastUpdateTime = Number(a.lastUpdateTime);
  return out;
}
