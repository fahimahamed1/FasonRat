import type { CommandHandler } from '../dispatcher.js';
import {
  clearCalls,
  deleteCallByDeviceId,
  replaceCalls,
  upsertCall,
  type CallInput,
} from '../../../../modules/devices/call-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log } from '../../../../shared/logger/index.js';
import { toIso } from './_shared.js';

const MAX_CALLS = 500;

function toInput(c: Record<string, unknown>): CallInput {
  const parsed = new Date(toIso(c.date));
  return {
    callId: c.id != null && Number.isFinite(Number(c.id)) ? Number(c.id) : null,
    number: String(c.number ?? ''),
    name: String(c.name ?? ''),
    duration: c.duration != null ? String(c.duration) : '0',
    type: Number.isFinite(Number(c.type)) ? Number(c.type) : -1,
    ...(c.countryIso != null ? { countryIso: String(c.countryIso) } : {}),
    ...(c.phoneAccountId != null ? { phoneAccountId: String(c.phoneAccountId) } : {}),
    date: Number.isNaN(parsed.getTime()) ? new Date() : parsed,
  };
}

function toApi(c: CallInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    number: c.number,
    name: c.name,
    duration: c.duration,
    date: c.date.toISOString(),
    type: c.type,
  };
  if (c.callId != null) out.id = c.callId;
  if (c.countryIso != null) out.countryIso = c.countryIso;
  if (c.phoneAccountId != null) out.phoneAccountId = c.phoneAccountId;
  return out;
}

export const calls: CommandHandler = {
  type: 'calls',
  async handle(req, _link, ctx) {
    const action = req.action;
    const data = req.data ?? {};

    if (action === 'list') {
      const raw = Array.isArray(data.calls) ? data.calls : [];
      const totalCount = Number(data.total ?? raw.length);
      const inputs = raw.slice(0, MAX_CALLS).map((c) => toInput(c as Record<string, unknown>));
      if (totalCount > MAX_CALLS) {
        log.warn(`Calls from ${ctx.deviceId} truncated to ${MAX_CALLS} of ${totalCount}`);
      }
      replaceCalls(ctx.deviceId, inputs);
      addLog('DATA', 'CALLS', `Calls from ${ctx.deviceId} (${inputs.length})`);
      ctx.replyCommand(req.id ?? '', `${inputs.length} calls`);
      ctx.broadcastTyped('calls', 'list', { calls: inputs.map(toApi) });
      return;
    }

    if (action === 'delete') {
      const ok = data.deleted === true;
      const id = Number(data.id);

      const idValid = Number.isFinite(id) && id > 0;
      const acted = ok && idValid;
      if (acted) {
        deleteCallByDeviceId(ctx.deviceId, id);
        addLog('COMMAND', 'CALLS', `Call log entry ${id} deleted from ${ctx.deviceId}`);
      } else if (ok && !idValid) {
        addLog('ERROR', 'CALLS', `Call delete from ${ctx.deviceId} had invalid id "${data.id}"`);
      }
      ctx.replyCommand(req.id ?? '', acted ? 'Call deleted' : 'Delete failed');
      ctx.broadcastTyped('calls', 'delete', { id, deleted: acted, success: acted });
      return;
    }

    if (action === 'clear') {
      const ok = data.cleared === true;
      const deletedCount = Number(data.deletedCount ?? 0);
      if (ok) {
        clearCalls(ctx.deviceId);
        addLog('COMMAND', 'CALLS', `Call log cleared on ${ctx.deviceId} (${deletedCount} removed)`);
      }
      ctx.replyCommand(req.id ?? '', ok ? `Cleared ${deletedCount} entries` : 'Clear failed');
      ctx.broadcastTyped('calls', 'clear', { cleared: ok, deletedCount, success: ok });
      return;
    }

    if (action === 'dial') {
      const ok = data.dialed === true;
      const number = String(data.number ?? '');
      addLog(ok ? 'COMMAND' : 'ERROR', 'CALLS', `${ok ? 'Dialed' : 'Failed to dial'} ${number} from ${ctx.deviceId}`);
      ctx.replyCommand(req.id ?? '', ok ? 'Call initiated' : 'Dial failed');
      ctx.broadcastTyped('calls', 'dial', { number, dialed: ok, success: ok });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    if (env.action !== 'new') return;
    const data = env.data ?? {};
    const input = toInput(data);
    if (input.callId == null) return;
    upsertCall(ctx.deviceId, input);
    addLog('DATA', 'CALLS', `New call on ${ctx.deviceId}: ${input.number} (${input.type})`);
    ctx.broadcastTyped('calls', 'new', { call: toApi(input) });
  },
};
