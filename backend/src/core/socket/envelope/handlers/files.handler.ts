import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { getDb } from '../../../../db/client.js';
import { clients } from '../../../../db/schema/index.js';
import { addLog } from '../../../../shared/audit/index.js';
import { eq } from 'drizzle-orm';

const FS_ACTIONS = new Set(['write', 'delete', 'rename', 'mkdir', 'copy', 'move', 'encrypt', 'decrypt']);

export const files: CommandHandler = {
  type: 'files',
  async handle(req, _link, ctx) {
    const data = req.data ?? {};
    const action = req.action;

    if (action === 'list') {
      if (data.error) {
        setState(ctx.deviceId, 'file_error', { error: String(data.error), timestamp: Date.now() });
        setState(ctx.deviceId, 'files', []);
        getDb()
          .update(clients)
          .set({ currentPath: String(data.path ?? '') })
          .where(eq(clients.id, ctx.deviceId))
          .run();
        addLog('ERROR', 'FILES', `File listing error from ${ctx.deviceId}: ${data.error}`);
        ctx.replyCommand(req.id ?? '', String(data.error));
        ctx.broadcastTyped('files', 'error', { error: String(data.error), path: data.path });
        return;
      }
      const list = Array.isArray(data.entries) ? data.entries : [];
      setState(ctx.deviceId, 'files', list);
      setState(ctx.deviceId, 'file_error', null);
      getDb()
        .update(clients)
        .set({ currentPath: String(data.path ?? '') })
        .where(eq(clients.id, ctx.deviceId))
        .run();
      addLog('DATA', 'FILES', `Files from ${ctx.deviceId}`, JSON.stringify({ path: data.path, count: list.length }));
      ctx.replyCommand(req.id ?? '', `${list.length} files`);
      ctx.broadcastTyped('files', 'list', { path: data.path, entries: list });
      return;
    }

    if (action === 'download' || action === 'thumbnail') {
      ctx.replyCommand(req.id ?? '', `${action} accepted`);
      return;
    }

    if (action === 'upload') {
      ctx.replyCommand(req.id ?? '', `Upload accepted`);
      return;
    }

    if (action === 'search') {
      ctx.replyCommand(req.id ?? '', `Search: ${data.query ?? ''}`);
      ctx.broadcastTyped('files', 'search', {
        query: data.query,
        path: data.path,
        results: Array.isArray(data.results) ? data.results : [],
        total: data.total ?? 0,
        capped: data.capped === true,
        timedOut: data.timedOut === true,
      });
      return;
    }

    if (FS_ACTIONS.has(action ?? '')) {
      const success = data.success !== false;
      ctx.replyCommand(req.id ?? '', `${action}: ${data.path ?? data.dst ?? ''}`);
      ctx.broadcastTyped('files', action ?? '', {
        path: data.path ?? data.dst,
        success,
      });
      return;
    }

    if (action === 'info') {
      ctx.replyCommand(req.id ?? '', `Info: ${data.path ?? ''}`);
      ctx.broadcastTyped('files', 'info', data);
      return;
    }

    if (action === 'read') {
      ctx.replyCommand(req.id ?? '', `Read: ${data.name ?? data.path ?? ''}`);
      ctx.broadcastTyped('files', 'read', data);
      return;
    }

    ctx.replyError(req.id ?? '', `Unknown files action: ${action ?? '(missing)'}`);
  },
};
