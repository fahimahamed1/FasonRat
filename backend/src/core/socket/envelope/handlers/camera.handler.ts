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
      ctx.streamRegistry.registerStream(
        ctx.connId,
        ctx.deviceId,
        streamId,
        'camera_stream',
        {
          cameraId: data.camera,
          mimeType: data.mimeType,
          intervalMs: data.intervalMs,
          rotation: data.rotation,
          torch: data.torch,
          zoom: data.zoom,
          width: data.width,
          height: data.height,
        },
        link,
      );
      ctx.replyCommand(req.id ?? '', action === 'switch_camera' ? 'Camera switched' : 'Stream started');
      ctx.broadcastTyped('camera', action, {
        transferId: streamId,
        cameraId: data.camera,
        mimeType: data.mimeType,
        intervalMs: data.intervalMs,
        rotation: data.rotation,
        torch: data.torch,
        zoom: data.zoom,
      });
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
