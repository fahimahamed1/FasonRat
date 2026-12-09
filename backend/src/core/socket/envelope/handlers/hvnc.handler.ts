import type { CommandHandler, HandlerContext } from '../dispatcher.js';
import type { Link, Envelope } from '../index.js';
import { addLog } from '../../../../shared/audit/index.js';
import { setState } from '../../../../modules/devices/client-repository.js';

function registerStream(ctx: HandlerContext, link: Link, streamId: unknown, codec: unknown): boolean {
  const id = Number(streamId);
  if (!Number.isFinite(id) || id <= 0) return false;
  const created = ctx.streamRegistry.registerStream(
    ctx.connId,
    ctx.deviceId,
    id,
    'hvnc_stream',
    { codec: codec ?? 'h264' },
    link,
  );
  if (created) addLog('DATA', 'HVNC', `HVNC stream registered for ${ctx.deviceId} streamId=${id}`);
  return created;
}

function persistStatus(ctx: HandlerContext, data: Record<string, unknown>): void {
  setState(ctx.deviceId, 'hvnc_status', {
    status: data.status,
    streaming: data.streaming === true,
    transferId: data.transferId,
    width: data.width,
    height: data.height,
    preset: data.preset,
    accessibilityEnabled: data.accessibilityEnabled === true,
    accessibilityConnected: data.accessibilityConnected === true,
    projectionReady: data.projectionReady === true,
    generation: data.generation,
    updatedAt: Date.now(),
  });
}

function broadcast(ctx: HandlerContext, action: string, data: Record<string, unknown>): void {
  ctx.broadcastTyped('hvnc', action, { codec: 'h264', ...data });
}

function broadcastStatus(ctx: HandlerContext, data: Record<string, unknown>): void {
  broadcast(ctx, 'status', {
    status: data.status,
    streaming: data.streaming,
    transferId: data.transferId,
    width: data.width,
    height: data.height,
    preset: data.preset,
    accessibilityEnabled: data.accessibilityEnabled,
    accessibilityConnected: data.accessibilityConnected,
    projectionReady: data.projectionReady,
    restarted: data.restarted === true,
    generation: data.generation,
  });
}

export const hvnc: CommandHandler = {
  type: 'hvnc',

  async handle(req: Envelope, link: Link, ctx: HandlerContext) {
    const data = req.data ?? {};
    const streamId = data.transferId;
    const action = req.action;

    if (action === 'start') {
      registerStream(ctx, link, streamId, data.codec);
      ctx.replyCommand(req.id ?? '', data.needsPermission === true ? 'Permission requested' : 'Started');
      broadcast(ctx, 'start', {
        started: data.started === true,
        transferId: streamId,
        needsPermission: data.needsPermission === true,
      });
      if (data.started !== true && data.needsPermission !== true) {
        broadcast(ctx, 'error', { error: 'HVNC start failed', originalAction: 'start', ok: false });
      }
      addLog(
        'COMMAND',
        'HVNC',
        `HVNC start for ${ctx.deviceId} (streamId=${Number(streamId)})${data.needsPermission === true ? ', permission requested' : ''}`,
      );
      return;
    }

    if (action === 'stop') {
      ctx.streamRegistry.abortStream(ctx.deviceId, 'hvnc_stream');
      persistStatus(ctx, { ...data, streaming: false });
      ctx.replyCommand(req.id ?? '', 'Stopped');
      broadcast(ctx, 'stop', { streaming: false, transferId: streamId });
      addLog('COMMAND', 'HVNC', `HVNC stop for ${ctx.deviceId}`);
      return;
    }

    if (action === 'restart') {
      registerStream(ctx, link, streamId, data.codec);
      ctx.replyCommand(req.id ?? '', 'Restarted');
      broadcast(ctx, 'restart', { streaming: data.streaming === true, transferId: streamId });
      if (data.streaming !== true && data.restarted !== true) {
        broadcast(ctx, 'error', { error: 'HVNC restart failed', originalAction: 'restart', ok: false });
      }
      addLog('COMMAND', 'HVNC', `HVNC restart for ${ctx.deviceId} streamId=${Number(streamId)}`);
      return;
    }

    if (action === 'status') {
      if (data.streaming === true) registerStream(ctx, link, data.transferId, data.codec);
      persistStatus(ctx, data);
      ctx.replyCommand(req.id ?? '', 'status');
      broadcastStatus(ctx, data);
      return;
    }

    if (action === 'input') {
      ctx.replyCommand(req.id ?? '', 'input');
      broadcast(ctx, 'input', data);
      return;
    }

    if (action === 'request_keyframe') {
      ctx.replyCommand(req.id ?? '', 'Keyframe requested');
      return;
    }
  },

  async onEvent(env: Envelope, link: Link, ctx: HandlerContext) {
    const data = env.data ?? {};

    if (env.action === 'status') {
      if (data.streaming === true && data.transferId) {
        registerStream(ctx, link, data.transferId, data.codec);
      }
      persistStatus(ctx, data);
      broadcastStatus(ctx, data);
      return;
    }

    if (env.action === 'stream_info') {
      if (data.transferId) registerStream(ctx, link, data.transferId, data.codec);
      broadcast(ctx, 'stream_info', {
        transferId: data.transferId,
        width: data.width,
        height: data.height,
        keyframe: data.keyframe === true,
        generation: data.generation,
      });
      return;
    }

    if (env.action === 'input_ack') {
      broadcast(ctx, 'input_ack', {
        completed: data.completed === true,
        timestamp: data.timestamp,
      });
      return;
    }

    if (env.action === 'error') {
      broadcast(ctx, 'error', {
        error: data.error ?? data.message ?? 'HVNC error',
        status: data.status,
        streaming: data.streaming === true,
        transferId: data.transferId,
        originalAction: data.originalAction ?? null,
        ok: false,
      });
      return;
    }
  },
};
