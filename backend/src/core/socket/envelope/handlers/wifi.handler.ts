import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';

export const wifi: CommandHandler = {
  type: 'wifi',
  async handle(req, _link, ctx) {
    const action = req.action;
    const data = req.data ?? {};

    if (action === 'scan') {
      if (data.error) {
        setState(ctx.deviceId, 'wifi_error', { error: String(data.error), timestamp: Date.now() });
        setState(ctx.deviceId, 'wifi', []);
        addLog('ERROR', 'WIFI', `WiFi scan error from ${ctx.deviceId}: ${data.error}`);
        ctx.replyCommand(req.id ?? '', String(data.error));
        ctx.broadcastTyped('wifi', 'error', { error: String(data.error), originalAction: 'scan' });
        return;
      }
      const networks = Array.isArray(data.networks) ? data.networks : [];
      setState(ctx.deviceId, 'wifi', networks);
      setState(ctx.deviceId, 'wifi_error', null);
      addLog('DATA', 'WIFI', `WiFi from ${ctx.deviceId} (${networks.length})`);
      ctx.replyCommand(req.id ?? '', `${networks.length} networks`);
      ctx.broadcastTyped('wifi', 'scan', { networks });
      return;
    }

    if (action === 'connect') {
      const ok = data.connected === true;
      const ssid = String(data.ssid ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'WIFI',
        `${ok ? 'Connected' : 'Failed to connect'} to ${ssid} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Connection initiated' : 'Connection failed');
      ctx.broadcastTyped('wifi', 'connect', { connected: ok, ssid, success: ok });
      return;
    }

    if (action === 'state') {
      const state = {
        enabled: data.enabled === true,
        connected: data.connected === true,
        ssid: String(data.ssid ?? ''),
        bssid: String(data.bssid ?? ''),
        rssi: data.rssi != null ? Number(data.rssi) : undefined,
        linkSpeed: data.linkSpeed != null ? Number(data.linkSpeed) : undefined,
        frequency: data.frequency != null ? Number(data.frequency) : undefined,
        ipAddress: String(data.ipAddress ?? ''),
        supplicantState: String(data.supplicantState ?? ''),
        ...(data.error != null ? { error: String(data.error) } : {}),
      };
      setState(ctx.deviceId, 'wifi_state', state);
      ctx.replyCommand(req.id ?? '', 'WiFi state retrieved');
      ctx.broadcastTyped('wifi', 'state', state);
      return;
    }

    if (action === 'disconnect') {
      const ok = data.disconnected === true;
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'WIFI',
        `${ok ? 'Disconnected' : 'Failed to disconnect'} WiFi on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Disconnected' : 'Disconnect failed');
      ctx.broadcastTyped('wifi', 'disconnect', { disconnected: ok, success: ok });
      return;
    }

    if (action === 'setEnabled') {
      const ok = data.applied === true;
      const enabled = data.enabled === true;
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'WIFI',
        `${ok ? `WiFi ${enabled ? 'enabled' : 'disabled'}` : 'Failed to set WiFi'} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? `WiFi ${enabled ? 'enabled' : 'disabled'}` : 'Set enabled failed');
      ctx.broadcastTyped('wifi', 'setEnabled', { enabled, applied: ok, success: ok });
      return;
    }
  },
};
