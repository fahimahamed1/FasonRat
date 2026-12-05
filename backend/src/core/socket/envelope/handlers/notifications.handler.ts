import type { CommandHandler } from '../dispatcher.js';
import {
  clearNotifications,
  removeNotification,
  replaceNotifications,
  upsertNotification,
  type NotificationInput,
} from '../../../../modules/devices/notification-repository.js';
import { getState, setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { toIso } from './_shared.js';

interface NotificationStatus {
  enabled: boolean;
  connected: boolean;
  timestamp: string;
}

function toInput(n: Record<string, unknown>): NotificationInput {
  const tsRaw = n.timestamp ?? n.postTime;
  const ts = new Date(toIso(tsRaw));
  return {
    packageName: String(n.packageName ?? ''),
    notifKey: String(n.id ?? ''),
    tag: String(n.tag ?? ''),
    ...(n.appName != null ? { appName: String(n.appName) } : {}),
    ...(n.title != null ? { title: String(n.title) } : {}),
    ...(n.content != null ? { content: String(n.content) } : {}),
    ...(n.postTime != null ? { postTime: String(n.postTime) } : {}),
    ...(n.ongoing != null ? { ongoing: n.ongoing === true } : {}),
    ...(n.clearable != null ? { clearable: n.clearable === true } : {}),
    ...(n.category != null ? { category: String(n.category) } : {}),
    ...(n.initial != null ? { initial: n.initial === true } : {}),
    ...(Array.isArray(n.actions) ? { actions: n.actions } : {}),
    timestamp: Number.isNaN(ts.getTime()) ? new Date() : ts,
  };
}

export const notifications: CommandHandler = {
  type: 'notifications',
  async handle(req, _link, ctx) {
    if (!['status', 'request', 'fetch', 'clear', 'send', 'reply'].includes(req.action ?? '')) return;
    const data = req.data ?? {};

    if (req.action === 'status') {
      const status: Record<string, unknown> = {
        enabled: data.enabled === true,
        connected: data.connected === true,
        timestamp: new Date().toISOString(),
      };
      setState(ctx.deviceId, 'notification_status', status);
      ctx.replyCommand(req.id ?? '', data.enabled === true ? 'Enabled' : 'Disabled');
      ctx.broadcastTyped('notifications', 'status', status);
      return;
    }

    if (req.action === 'request') {
      ctx.replyCommand(req.id ?? '', 'Requested');
      ctx.broadcastTyped('notifications', 'request', { requested: data.requested === true });
      return;
    }

    if (req.action === 'fetch') {
      const list = Array.isArray(data.notifications) ? (data.notifications as Record<string, unknown>[]) : [];
      const inputs = list.map(toInput);
      replaceNotifications(ctx.deviceId, inputs);
      addLog('DATA', 'NOTIFICATIONS', `Fetched ${inputs.length} active notifications from ${ctx.deviceId}`);
      ctx.replyCommand(req.id ?? '', `${inputs.length} notifications`);
      ctx.broadcastTyped('notifications', 'list', { notifications: list });
      return;
    }

    if (req.action === 'clear') {
      const ok = data.cleared === true;
      const packageName = String(data.packageName ?? '');
      const id = Number(data.id ?? -1);

      const idValid = Number.isFinite(id) && id >= 0;
      let acted = ok;
      if (ok) {
        if (packageName && idValid) {
          removeNotification(ctx.deviceId, packageName, String(id));
        } else if (!packageName) {
          clearNotifications(ctx.deviceId);
        } else {
          acted = false;
        }
      }
      addLog(
        acted ? 'COMMAND' : 'ERROR',
        'NOTIFICATIONS',
        `${acted ? 'Cleared' : 'Failed to clear'} notification from ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', acted ? 'Cleared' : 'Clear failed');
      ctx.broadcastTyped('notifications', 'clear', { packageName, id, cleared: acted, success: acted });
      return;
    }

    if (req.action === 'send') {
      const ok = data.sent === true;
      const title = String(data.title ?? '');
      const message = String(data.message ?? '');
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'NOTIFICATIONS',
        `${ok ? 'Sent' : 'Failed to send'} notification to ${ctx.deviceId}: ${title}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Notification sent' : 'Send failed');
      ctx.broadcastTyped('notifications', 'sent', { title, message, sent: ok, success: ok });
      return;
    }

    if (req.action === 'reply') {
      const ok = data.replied === true;
      const packageName = String(data.packageName ?? '');
      const notificationId = Number(data.id ?? -1);
      addLog(
        ok ? 'COMMAND' : 'ERROR',
        'NOTIFICATIONS',
        `${ok ? 'Replied to' : 'Failed to reply to'} ${packageName}/${notificationId} on ${ctx.deviceId}`,
      );
      ctx.replyCommand(req.id ?? '', ok ? 'Reply sent' : 'Reply failed');
      ctx.broadcastTyped('notifications', 'reply', { packageName, id: notificationId, replied: ok, success: ok });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    const data = env.data ?? {};

    if (env.action === 'posted') {
      const input = toInput(data);
      upsertNotification(ctx.deviceId, input);
      const entry = buildEntry(data, input);
      addLog('DATA', 'NOTIFICATIONS', `Notification from ${ctx.deviceId}`);
      ctx.broadcastTyped('notifications', 'posted', entry);
      return;
    }

    if (env.action === 'removed') {
      addLog('DATA', 'NOTIFICATIONS', `Notification removed on ${ctx.deviceId}`);
      const removedId = String(data.id ?? '');
      const removedPkg = String(data.packageName ?? '');
      if (removedId && removedPkg) {
        removeNotification(ctx.deviceId, removedPkg, removedId);
      }
      ctx.broadcastTyped('notifications', 'removed', { id: removedId, packageName: removedPkg });
      return;
    }

    if (env.action === 'status') {
      const connected = data.connected === true;
      const existing = getState<NotificationStatus>(ctx.deviceId, 'notification_status');

      const parsed = new Date(toIso(data.timestamp));
      const timestamp = Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
      const status: Record<string, unknown> = {
        enabled: connected || existing?.enabled === true,
        connected,
        timestamp,
      };
      setState(ctx.deviceId, 'notification_status', status);
      ctx.broadcastTyped('notifications', 'status', status);
    }
  },
};

function buildEntry(data: Record<string, unknown>, input: NotificationInput): Record<string, unknown> {
  const numericKey = Number(input.notifKey);
  const entry: Record<string, unknown> = {
    appName: data.appName,
    title: data.title,
    content: data.content,
    postTime: data.postTime,
    id: input.notifKey !== '' && Number.isFinite(numericKey) ? numericKey : input.notifKey,
    tag: data.tag,
    packageName: data.packageName,
    ongoing: data.ongoing,
    clearable: data.clearable,
    category: data.category,
    initial: data.initial,
    timestamp: input.timestamp.toISOString(),
  };
  if (Array.isArray(data.actions)) entry.actions = data.actions;
  return entry;
}
