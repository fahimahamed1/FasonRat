import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';

export const mic: CommandHandler = {
  type: 'mic',
  async handle(req, link, ctx) {
    const data = req.data ?? {};
    const action = req.action;

    if (action === 'start') {
      if (data.error) {
        ctx.replyError(req.id ?? '', String(data.error ?? 'Mic start failed'));
        ctx.broadcastTyped('mic', 'error', {
          error: String(data.error),
          originalAction: 'start',
          ok: false,
        });
        return;
      }
      ctx.replyCommand(req.id ?? '', 'Recording started');
      ctx.broadcastTyped('mic', 'start', { status: 'recording', duration: data.seconds });
      setState(ctx.deviceId, 'mic_status', { status: 'recording', duration: data.seconds, timestamp: Date.now() });
      return;
    }

    if (action === 'stop') {
      ctx.replyCommand(req.id ?? '', 'Stopped');
      ctx.broadcastTyped('mic', 'stop', {});
      setState(ctx.deviceId, 'mic_status', null);
      return;
    }

    if (action === 'status') {
      ctx.replyCommand(req.id ?? '', 'Status');
      ctx.broadcastTyped('mic', 'status', { recording: data.recording === true, streaming: data.streaming === true });
      return;
    }

    if (action === 'stream_start') {
      const streamId = Number(data.transferId);
      if (Number.isFinite(streamId) && streamId > 0) {
        ctx.streamRegistry.registerStream(
          ctx.connId,
          ctx.deviceId,
          streamId,
          'mic_stream',
          {
            sampleRate: data.sampleRate,
            channels: data.channels,
            encoding: data.encoding,
          },
          link,
        );
        ctx.replyCommand(req.id ?? '', 'Stream started');
        ctx.broadcastTyped('mic', 'stream_start', {
          transferId: streamId,
          sampleRate: data.sampleRate,
          channels: data.channels,
          encoding: data.encoding,
        });
      } else {
        ctx.replyError(req.id ?? '', 'Stream failed: no transferId in device reply');
        ctx.broadcastTyped('mic', 'error', {
          error: 'Mic stream failed to start',
          originalAction: 'stream_start',
          ok: false,
        });
      }
      return;
    }

    if (action === 'stream_stop') {
      ctx.streamRegistry.abortStream(ctx.deviceId, 'mic_stream');
      ctx.replyCommand(req.id ?? '', 'Stream stopped');
      ctx.broadcastTyped('mic', 'stream_stop', { streaming: false });
      return;
    }

    if (action === 'stream_error') {
      ctx.replyCommand(req.id ?? '', 'Stream error');
      ctx.broadcastTyped('mic', 'stream_error', { error: data.error });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    if (env.action === 'stream_error') {
      ctx.broadcastTyped('mic', 'stream_error', { error: env.data?.error });
      return;
    }
    ctx.broadcastTyped('mic', env.action ?? 'unknown', env.data ?? {});
  },
};
