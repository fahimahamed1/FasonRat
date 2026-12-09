import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { getDb } from '../../../../db/client.js';
import { clients } from '../../../../db/schema/index.js';
import { log } from '../../../../shared/logger/index.js';
import { eq } from 'drizzle-orm';

function validateCameras(cams: unknown): boolean {
  if (!Array.isArray(cams)) return false;
  for (const c of cams) {
    if (!c || typeof c !== 'object') return false;
    const obj = c as Record<string, unknown>;
    if (typeof obj.id !== 'number' || !Number.isFinite(obj.id)) return false;
    if (typeof obj.name !== 'string') return false;
  }
  return true;
}

export const camera: CommandHandler = {
  type: 'camera',
  async handle(req, link, ctx) {
    const data = req.data ?? {};
    const action = req.action;

    if (action === 'list') {
      const cams = Array.isArray(data.cameras) ? data.cameras : [];
      if (cams.length > 0 && !validateCameras(cams)) {
        ctx.replyError(req.id ?? '', 'Invalid camera list payload');
        log.warn(`Camera list validation failed for ${ctx.deviceId}`);
        return;
      }
      setState(ctx.deviceId, 'cameras', cams);
      getDb()
        .update(clients)
        .set({ cameraPermission: data.hasPermission === true })
        .where(eq(clients.id, ctx.deviceId))
        .run();
      ctx.replyCommand(req.id ?? '', `${cams.length} cameras`);
      ctx.broadcastTyped('camera', 'list', { cameras: cams, hasPermission: data.hasPermission === true });
      return;
    }

    if (action === 'status') {
      const status = {
        capturing: data.capturing === true,
        recording: data.recording === true,
        streaming: data.streaming === true,
        providerReady: data.providerReady === true,
        hasPermission: data.hasPermission === true,
        codec: typeof data.codec === 'string' ? data.codec : undefined,
        width: typeof data.width === 'number' ? data.width : undefined,
        height: typeof data.height === 'number' ? data.height : undefined,
        rotation: typeof data.rotation === 'number' ? data.rotation : undefined,
        torch: typeof data.torch === 'boolean' ? data.torch : undefined,
        zoom: typeof data.zoom === 'number' ? data.zoom : undefined,
        frameCount: typeof data.frameCount === 'number' ? data.frameCount : undefined,
        bytesSent: typeof data.bytesSent === 'number' ? data.bytesSent : undefined,
        elapsedSec: typeof data.elapsedSec === 'number' ? data.elapsedSec : undefined,
        lastFrameAgoMs: typeof data.lastFrameAgoMs === 'number' ? data.lastFrameAgoMs : undefined,
        backpressured: typeof data.backpressured === 'boolean' ? data.backpressured : undefined,
        effectiveBitrateKbps:
          typeof data.effectiveBitrateKbps === 'number' ? data.effectiveBitrateKbps : undefined,
        effectiveFps: typeof data.effectiveFps === 'number' ? data.effectiveFps : undefined,
        timestamp: Date.now(),
      };
      setState(ctx.deviceId, 'camera_status', status);
      ctx.replyCommand(req.id ?? '', 'Status');
      ctx.broadcastTyped('camera', 'status', status);
      return;
    }

    if (action === 'capture') {
      if (data.error) {
        ctx.replyError(req.id ?? '', String(data.error ?? 'Capture failed'));
        ctx.broadcastTyped('camera', 'error', {
          error: String(data.error),
          originalAction: 'capture',
          ok: false,
        });
        return;
      }
      ctx.replyCommand(req.id ?? '', 'Capture accepted');
      return;
    }

    if (action === 'record_start') {
      if (data.status === 'recording') {
        ctx.replyCommand(req.id ?? '', 'Recording started');
        ctx.broadcastTyped('camera', 'record_start', { status: 'recording', cameraId: data.camera });
        return;
      }

      ctx.replyError(req.id ?? '', String(data.error ?? 'Record start failed'));
      ctx.broadcastTyped('camera', 'error', {
        error: String(data.error ?? 'Record start failed'),
        originalAction: 'record_start',
        ok: false,
      });
      return;
    }

    if (action === 'stream_start' || action === 'switch_camera') {
      const streamId = Number(data.transferId);
      if (!Number.isFinite(streamId) || streamId <= 0) {
        ctx.replyError(req.id ?? '', `${action} failed: no transferId in device reply`);
        ctx.broadcastTyped('camera', 'error', {
          error: `${action} failed: no transferId`,
          originalAction: action,
          ok: false,
        });
        return;
      }
      const streamMeta = {
        codec: typeof data.codec === 'string' ? data.codec : 'h264',
        cameraId: data.camera,
        width: data.width,
        height: data.height,
        rotation: data.rotation,
        torch: data.torch,
        zoom: data.zoom,
        fps: data.fps,
        bitrateKbps: data.bitrateKbps,
      };
      ctx.streamRegistry.registerStream(
        ctx.connId,
        ctx.deviceId,
        streamId,
        'camera_stream',
        streamMeta,
        link,
      );
      ctx.replyCommand(req.id ?? '', action === 'switch_camera' ? 'Camera switched' : 'Stream started');
      ctx.broadcastTyped('camera', action, {
        transferId: streamId,
        ...streamMeta,
      });
      return;
    }

    if (action === 'request_keyframe') {
      ctx.replyCommand(req.id ?? '', 'Keyframe requested');
      return;
    }

    if (action === 'stream_stop' || action === 'record_stop') {
      if (action === 'stream_stop') {
        ctx.streamRegistry.abortStream(ctx.deviceId, 'camera_stream');
      }
      ctx.replyCommand(req.id ?? '', action === 'stream_stop' ? 'Stream stopped' : 'Recording stopped');
      ctx.broadcastTyped('camera', action, { [action === 'stream_stop' ? 'streaming' : 'recording']: false });
      return;
    }

    if (action === 'torch' || action === 'zoom') {
      ctx.replyCommand(
        req.id ?? '',
        action === 'torch' ? `Torch ${data.torch === true ? 'on' : 'off'}` : `Zoom ${data.zoom}`,
      );
      ctx.broadcastTyped('camera', action, { torch: data.torch, zoom: data.zoom, ok: data.ok !== false });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    ctx.broadcastTyped('camera', env.action ?? 'unknown', env.data ?? {});
  },
};
