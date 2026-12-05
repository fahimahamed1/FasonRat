import type { CommandHandler } from '../dispatcher.js';
import { setState, getState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log } from '../../../../shared/logger/index.js';

interface RansomeEvent {
  at: number;
  action: string;
  manifestId?: string | null;
  ok: boolean;
  detail?: string | null;
}

const MAX_EVENTS = 20;

function appendEvent(deviceId: string, ev: RansomeEvent): RansomeEvent[] {
  const existing = getState<RansomeEvent[]>(deviceId, 'ransome_events') ?? [];
  const next = [...existing, ev];
  if (next.length > MAX_EVENTS) next.splice(0, next.length - MAX_EVENTS);
  setState(deviceId, 'ransome_events', next);
  return next;
}

interface RansomeStatus {
  state: string;
  locked?: boolean;
  manifestId?: string | null;
  startedAt?: number | null;
  finishedAt?: number | null;
  note?: string | null;
  hasKey?: boolean;
  disableCameraApplied?: boolean;
  capabilities?: Record<string, boolean> | null;
  overlayShown?: boolean;
  error?: string | null;

  [key: string]: unknown;
}

function mergeStatus(deviceId: string, patch: Partial<RansomeStatus>): RansomeStatus {
  const prev = getState<RansomeStatus>(deviceId, 'ransome_status') ?? { state: 'unknown' };
  const next: RansomeStatus = { ...prev, ...patch };
  setState(deviceId, 'ransome_status', next);
  return next;
}

export const ransome: CommandHandler = {
  type: 'ransome',

  async handle(req, _link, ctx) {
    const action = req.action ?? '';

    if (action === 'status' && req.data && typeof req.data === 'object') {
      const data = req.data as Record<string, unknown>;
      const status: RansomeStatus = {
        state: typeof data.state === 'string' ? data.state : 'unknown',
        locked: data.locked === true,
        manifestId: typeof data.manifestId === 'string' ? data.manifestId : null,
        startedAt: typeof data.startedAt === 'number' ? data.startedAt : null,
        finishedAt: typeof data.finishedAt === 'number' ? data.finishedAt : null,
        note: typeof data.note === 'string' ? data.note : null,
        hasKey: data.hasKey === true,
        disableCameraApplied: data.disableCameraApplied === true,
        capabilities:
          data.capabilities && typeof data.capabilities === 'object'
            ? (data.capabilities as Record<string, boolean>)
            : null,
        overlayShown: data.overlayShown === true,
        error: null,
      };
      setState(ctx.deviceId, 'ransome_status', status);
      ctx.broadcastTyped('ransome', 'status', status);
      ctx.replyCommand(req.id ?? '', 'status');
      return;
    }
    ctx.replyCommand(req.id ?? '', `${action} acknowledged`);
  },

  async onEvent(env, _link, ctx) {
    const data = env.data ?? {};
    const action = env.action;

    if (!action) {
      ctx.replyError('', 'Missing action');
      return;
    }

    switch (action) {
      case 'lock_start': {
        const manifestId = String(data.manifestId ?? '');
        if (!manifestId) {
          ctx.replyError('', 'Missing manifestId');
          return;
        }
        const startedAt = typeof data.startedAt === 'number' ? data.startedAt : Date.now();
        const note = typeof data.note === 'string' ? data.note : '';
        const status: RansomeStatus = {
          state: 'locking',
          manifestId,
          startedAt,
          finishedAt: null,
          note,
          hasKey: data.hasKey === true,

          disableCameraApplied: data.disableCameraApplied === true,
          capabilities: null,
          overlayShown: false,
          error: null,
        };
        setState(ctx.deviceId, 'ransome_status', status);
        appendEvent(ctx.deviceId, {
          at: startedAt,
          action: 'lock_start',
          manifestId,
          ok: true,
          detail: note || null,
        });
        addLog('SECURITY', 'RANSOME', `Lock started on ${ctx.deviceId} (manifest ${manifestId})`);
        ctx.broadcastTyped('ransome', 'lock_start', {
          manifestId,
          startedAt,
          note,
          hasKey: status.hasKey,
        });
        return;
      }

      case 'locked': {
        const manifestId = String(data.manifestId ?? '');
        const finishedAt = typeof data.finishedAt === 'number' ? data.finishedAt : Date.now();
        const capabilities =
          data.capabilities && typeof data.capabilities === 'object'
            ? (data.capabilities as Record<string, boolean>)
            : null;

        const status = mergeStatus(ctx.deviceId, {
          state: 'locked',
          locked: true,
          manifestId,
          finishedAt,
          note: typeof data.note === 'string' ? data.note : undefined,

          disableCameraApplied: data.disableCameraApplied === true ? true : undefined,
          hasKey: data.hasKey === true ? true : undefined,
          capabilities,
          overlayShown: data.overlayShown === true,
          error: null,
        });
        appendEvent(ctx.deviceId, {
          at: finishedAt,
          action: 'locked',
          manifestId,
          ok: true,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} LOCKED (manifest ${manifestId || '?'})`);
        ctx.broadcastTyped('ransome', 'locked', status);
        return;
      }

      case 'unlock_start': {
        const manifestId = String(data.manifestId ?? '');
        mergeStatus(ctx.deviceId, {
          state: 'unlocking',
          manifestId,
          finishedAt: null,
          error: null,
        });
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: 'unlock_start',
          manifestId,
          ok: true,
        });
        addLog('SECURITY', 'RANSOME', `Unlock started on ${ctx.deviceId}`);
        ctx.broadcastTyped('ransome', 'unlock_start', { manifestId });
        return;
      }

      case 'unlocked': {
        const manifestId = String(data.manifestId ?? '');
        const finishedAt = typeof data.finishedAt === 'number' ? data.finishedAt : Date.now();
        const status: RansomeStatus = {
          state: 'unlocked',
          manifestId,
          startedAt: null,
          finishedAt,
          note: null,
          hasKey: false,
          disableCameraApplied: false,
          capabilities: null,
          overlayShown: false,
          error: null,
        };
        setState(ctx.deviceId, 'ransome_status', status);
        appendEvent(ctx.deviceId, {
          at: finishedAt,
          action: 'unlocked',
          manifestId,
          ok: true,
          detail: null,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} UNLOCKED`);
        ctx.broadcastTyped('ransome', 'unlocked', status);
        return;
      }

      case 'unlock_partial': {
        const manifestId = String(data.manifestId ?? '');
        const finishedAt = typeof data.finishedAt === 'number' ? data.finishedAt : Date.now();
        const message = typeof data.message === 'string' ? data.message : 'Unlock partial failure';
        const status = mergeStatus(ctx.deviceId, {
          state: 'locked',
          manifestId,
          finishedAt,
          error: message,
        });
        appendEvent(ctx.deviceId, {
          at: finishedAt,
          action: 'unlock_partial',
          manifestId,
          ok: false,
          detail: message,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} UNLOCK PARTIAL: ${message}`);
        ctx.broadcastTyped('ransome', 'unlock_partial', { ...status, message });
        return;
      }

      case 'force_cleared': {
        const manifestId = String(data.manifestId ?? '');
        const finishedAt = typeof data.finishedAt === 'number' ? data.finishedAt : Date.now();
        const status: RansomeStatus = {
          state: 'unlocked',
          manifestId,
          startedAt: null,
          finishedAt,
          note: null,
          hasKey: false,
          disableCameraApplied: false,
          capabilities: null,
          overlayShown: false,
          error: null,
        };
        setState(ctx.deviceId, 'ransome_status', status);
        appendEvent(ctx.deviceId, {
          at: finishedAt,
          action: 'force_cleared',
          manifestId,
          ok: true,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} FORCE-CLEARED by admin (manifest ${manifestId || '?'})`);
        ctx.broadcastTyped('ransome', 'force_cleared', status);
        return;
      }

      case 'note': {
        const text = typeof data.text === 'string' ? data.text : '';
        setState(ctx.deviceId, 'ransome_note', { text, updatedAt: Date.now() });
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: 'note',
          ok: true,
          detail: text ? `note updated (${text.length} chars)` : 'note cleared',
        });
        ctx.broadcastTyped('ransome', 'note', { text });
        return;
      }

      case 'refresh_overlay': {
        ctx.broadcastTyped('ransome', 'refresh_overlay', {});
        return;
      }

      case 'unlock_attempt': {
        const manifestId = String(data.manifestId ?? '');
        const ok = data.ok === true;
        const reason = typeof data.reason === 'string' ? data.reason : ok ? 'ok' : 'failed';
        const attempts = typeof data.attempts === 'number' ? data.attempts : 0;
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: 'unlock_attempt',
          manifestId,
          ok,
          detail: `${reason} (attempt ${attempts})`,
        });
        ctx.broadcastTyped('ransome', 'unlock_attempt', { manifestId, ok, reason, attempts });
        return;
      }

      case 'wipe_device': {
        const manifestId = String(data.manifestId ?? '');
        const ok = data.ok === true;
        const reason = typeof data.reason === 'string' ? data.reason : ok ? 'ok' : 'failed';
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: 'wipe_device',
          manifestId,
          ok,
          detail: reason,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} wipe ${ok ? 'OK' : 'FAILED'}: ${reason}`);
        ctx.broadcastTyped('ransome', 'wipe_device', { manifestId, ok, reason });
        return;
      }

      case 'no_overlay': {
        const manifestId = String(data.manifestId ?? '');
        const reason = typeof data.reason === 'string' ? data.reason : 'overlay permission missing';
        const status = mergeStatus(ctx.deviceId, {
          manifestId,
          overlayShown: false,
          error: `Overlay permission missing: ${reason}`,
        });
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: 'no_overlay',
          manifestId,
          ok: false,
          detail: reason,
        });
        addLog('SECURITY', 'RANSOME', `Device ${ctx.deviceId} overlay permission missing, ransom note not shown`);
        ctx.broadcastTyped('ransome', 'no_overlay', { manifestId, reason, status });
        return;
      }

      case 'rejected': {
        const originalAction = String(data.action ?? '');
        const reason = typeof data.reason === 'string' ? data.reason : 'rejected';
        const manifestId = typeof data.manifestId === 'string' ? data.manifestId : null;
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: originalAction || 'rejected',
          manifestId,
          ok: false,
          detail: `rejected: ${reason}`,
        });

        ctx.broadcastTyped('ransome', 'rejected', { action: originalAction, reason, manifestId });
        return;
      }

      case 'status': {
        const status: RansomeStatus = {
          state: typeof data.state === 'string' ? data.state : 'unknown',
          locked: data.locked === true,
          manifestId: typeof data.manifestId === 'string' ? data.manifestId : null,
          startedAt: typeof data.startedAt === 'number' ? data.startedAt : null,
          finishedAt: typeof data.finishedAt === 'number' ? data.finishedAt : null,
          note: typeof data.note === 'string' ? data.note : null,
          hasKey: data.hasKey === true,
          disableCameraApplied: data.disableCameraApplied === true,
          capabilities:
            data.capabilities && typeof data.capabilities === 'object'
              ? (data.capabilities as Record<string, boolean>)
              : null,
          overlayShown: data.overlayShown === true,
          error: null,
        };
        setState(ctx.deviceId, 'ransome_status', status);
        ctx.broadcastTyped('ransome', 'status', status);
        return;
      }

      case 'error': {
        const message = String(data.message ?? 'Unknown ransome error');
        const originalAction = String(data.action ?? '');
        const manifestId = typeof data.manifestId === 'string' ? data.manifestId : null;
        mergeStatus(ctx.deviceId, {
          state: 'failed',
          manifestId: manifestId ?? undefined,
          error: message,
        });
        appendEvent(ctx.deviceId, {
          at: Date.now(),
          action: originalAction || 'error',
          manifestId,
          ok: false,
          detail: message,
        });
        addLog('SECURITY', 'RANSOME', `Ransome error on ${ctx.deviceId} (${originalAction}): ${message}`);
        ctx.broadcastTyped('ransome', 'error', { action: originalAction, message, manifestId });
        return;
      }

      default: {
        log.warn(`Unknown ransome event: ${action}`);
      }
    }
  },
};
