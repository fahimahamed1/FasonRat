import type { CommandHandler } from '../dispatcher.js';
import {
  deleteClipboardEvent,
  insertClipboardEvent,
  lastClipboardText,
} from '../../../../modules/devices/clipboard-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { toIso } from './_shared.js';

export const clipboard: CommandHandler = {
  type: 'clipboard',
  async handle(req, _link, ctx) {
    const action = req.action;
    const data = req.data ?? {};

    if (action === 'delete') {
      const ok = data.deleted === true;
      const timestamp = String(data.timestamp ?? '');
      const text = typeof data.text === 'string' ? data.text : null;
      if (ok && timestamp) {
        const date = new Date(timestamp);
        const deleted = Number.isNaN(date.getTime()) ? false : deleteClipboardEvent(ctx.deviceId, date, text) > 0;
        if (deleted) {
          addLog('DATA', 'CLIPBOARD', `Clipboard entry deleted from ${ctx.deviceId}`);
        }
        ctx.replyCommand(req.id ?? '', deleted ? 'Entry deleted' : 'Entry not found');
        ctx.broadcastTyped('clipboard', 'delete', { timestamp, text, deleted, success: deleted });
      } else {
        ctx.replyCommand(req.id ?? '', 'Delete failed');
        ctx.broadcastTyped('clipboard', 'delete', { timestamp, deleted: false, success: false });
      }
      return;
    }

    if (!['status', 'read', 'start', 'stop', 'set', 'clear'].includes(action ?? '')) return;

    if (action === 'set') {
      const ok = data.set === true;
      const text = String(data.text ?? '');
      if (ok && text) {
        insertClipboardEvent(ctx.deviceId, {
          text,
          length: Number(data.length ?? text.length),
          label: 'fason',
          mimeType: null,
          timestamp: new Date(),
        });
        addLog('COMMAND', 'CLIPBOARD', `Clipboard set on ${ctx.deviceId} (${text.length} chars)`);
      }
      ctx.replyCommand(req.id ?? '', ok ? 'Clipboard set' : 'Set failed');
      ctx.broadcastTyped('clipboard', 'set', {
        set: ok,
        success: ok,
        text,
        length: Number(data.length ?? text.length),
      });
      return;
    }

    if (action === 'clear') {
      const ok = data.cleared === true;
      if (ok) {
        addLog('COMMAND', 'CLIPBOARD', `Clipboard cleared on ${ctx.deviceId}`);
      }
      ctx.replyCommand(req.id ?? '', ok ? 'Clipboard cleared' : 'Clear failed');
      ctx.broadcastTyped('clipboard', 'clear', { cleared: ok, success: ok });
      return;
    }

    const running = data.running === true;
    ctx.replyCommand(req.id ?? '', `Clipboard ${running ? 'running' : 'stopped'}`);
    ctx.broadcastTyped('clipboard', action ?? '', { running });
  },
  async onEvent(env, _link, ctx) {
    if (env.action !== 'changed') return;
    const data = env.data ?? {};
    const text = String(data.text ?? '');
    if (!text || text.trim().length === 0) return;

    const timestamp = new Date(toIso(data.timestamp));
    const entry = {
      text,
      length: Number(data.length ?? text.length),
      label: data.label != null ? String(data.label) : null,
      mimeType: data.mimeType != null ? String(data.mimeType) : null,
      timestamp: Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
    };
    if (lastClipboardText(ctx.deviceId) === text) {
      return;
    }
    insertClipboardEvent(ctx.deviceId, entry);
    addLog('DATA', 'CLIPBOARD', `Clipboard from ${ctx.deviceId}`);
    ctx.broadcastTyped('clipboard', 'changed', {
      text: entry.text,
      length: entry.length,
      label: entry.label,
      mimeType: entry.mimeType,
      timestamp: entry.timestamp.toISOString(),
    });
  },
};
