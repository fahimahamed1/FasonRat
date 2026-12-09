import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { getDb } from '../../../../db/client.js';
import { clients } from '../../../../db/schema/index.js';
import { eq } from 'drizzle-orm';

export const visibility: CommandHandler = {
  type: 'visibility',
  async handle(req, _link, ctx) {
    const action = req.action ?? '';
    if (!['hide', 'show', 'status'].includes(action)) {
      ctx.replyError(req.id ?? '', `Unknown visibility action: ${action}`);
      return;
    }
    const data = req.data ?? {};
    const hidden = data.hidden === true;

    const rawState = data.state;
    const state = rawState != null && Number.isFinite(Number(rawState)) ? Number(rawState) : undefined;

    if (action === 'hide' || action === 'show') {
      getDb().update(clients).set({ visibilityHidden: hidden }).where(eq(clients.id, ctx.deviceId)).run();
      addLog('DATA', 'VISIBILITY', `App ${hidden ? 'hidden' : 'shown'} on ${ctx.deviceId}`);
      setState(ctx.deviceId, 'visibility_status', { hidden });
    } else {
      const row = getDb()
        .select({ visibilityHidden: clients.visibilityHidden })
        .from(clients)
        .where(eq(clients.id, ctx.deviceId))
        .get();
      if (row && row.visibilityHidden !== hidden) {
        getDb().update(clients).set({ visibilityHidden: hidden }).where(eq(clients.id, ctx.deviceId)).run();
      }
      setState(ctx.deviceId, 'visibility_status', { hidden });
    }

    const summary = action === 'status' ? `Status: ${hidden ? 'hidden' : 'visible'}` : hidden ? 'Hidden' : 'Shown';
    ctx.replyCommand(req.id ?? '', summary);
    ctx.broadcastTyped('visibility', action, {
      hidden,
      status: hidden ? 'hidden' : 'visible',
      ...(state != null ? { state } : {}),
    });
  },
};
