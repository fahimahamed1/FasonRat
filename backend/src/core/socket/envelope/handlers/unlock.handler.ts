import type { CommandHandler } from '../dispatcher.js';
import { insertUnlockEvent } from '../../../../modules/devices/unlock-repository.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';

export const unlock: CommandHandler = {
  type: 'unlock',
  async handle(req, _link, ctx) {
    if (!['start', 'lock', 'cancel', 'status'].includes(req.action ?? '')) {
      ctx.replyError(req.id ?? '', `Unknown unlock action: ${req.action}`);
      ctx.broadcastTyped('unlock', 'error', {
        error: `Unknown unlock action: ${req.action ?? ''}`,
        originalAction: req.action ?? null,
        ok: false,
      });
      return;
    }
    const data = req.data ?? {};

    setState(ctx.deviceId, 'unlock_status', {
      action: req.action,
      started: data.started === true,
      locked: data.locked,
      connected: data.connected,
      lockScreenType: data.lockScreenType,
      screenOn: data.screenOn,
      updatedAt: Date.now(),
    });

    if (req.action === 'start') {
      addLog(
        'COMMAND',
        'UNLOCK',
        `Unlock requested on ${ctx.deviceId}${data.locked === false ? ' (already unlocked)' : ''}`,
      );
      record(
        ctx.deviceId,
        'unlock',
        'started',
        `Unlock requested${data.locked === false ? ' (already unlocked)' : ''}`,
        data.locked === true,
      );
    } else if (req.action === 'lock') {
      addLog('COMMAND', 'UNLOCK', `Lock requested on ${ctx.deviceId}`);
      record(ctx.deviceId, 'lock', 'started', 'Lock requested', data.locked === true);
    } else if (req.action === 'cancel') {
      addLog('COMMAND', 'UNLOCK', `Unlock cancelled on ${ctx.deviceId}`);
      record(ctx.deviceId, 'cancel', 'cancelled', 'Operation cancelled by operator', data.locked === true);
    }
    ctx.replyCommand(req.id ?? '', `${req.action} dispatched`);
    ctx.broadcastTyped('unlock', req.action!, {
      started: data.started === true,
      locked: data.locked,
      connected: data.connected,
      lockScreenType: data.lockScreenType,
      screenOn: data.screenOn,
    });
  },
  async onEvent(env, _link, ctx) {
    if (env.action !== 'result') return;
    const data = env.data ?? {};

    setState(ctx.deviceId, 'unlock_status', {
      outcome: data.outcome,
      message: data.message,
      locked: data.locked,
      updatedAt: Date.now(),
    });

    record(
      ctx.deviceId,
      data.outcome === 'locked' ? 'lock' : 'unlock',
      String(data.outcome ?? 'unknown'),
      String(data.message ?? ''),
      data.locked === true,
    );

    addLog(
      'DATA',
      'UNLOCK',
      `Unlock result from ${ctx.deviceId}: ${data.outcome ?? 'unknown'}`,
      JSON.stringify({ outcome: data.outcome, message: data.message }),
    );
    ctx.broadcastTyped('unlock', 'result', {
      outcome: data.outcome,
      message: data.message,
      locked: data.locked,
    });
  },
};

function record(deviceId: string, action: string, outcome: string, message: string, locked: boolean): void {
  insertUnlockEvent(deviceId, { action, outcome, message, locked, timestamp: new Date() });
}
