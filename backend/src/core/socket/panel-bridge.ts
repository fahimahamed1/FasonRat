import type { Server } from 'socket.io';
import type { StreamSession } from './transport/stream/stream-registry.js';
import { PanelHistory, isReplayableEvent } from './panel-history.js';

export interface PanelBridge {
  relayStream(
    session: StreamSession,
    seq: number,
    payload: Buffer,
    meta?: { ptsUs?: number; generation?: number; flags?: number },
  ): void;

  broadcast(deviceId: string, event: string, data: Record<string, unknown>, binary?: Buffer): void;

  broadcastBinary(deviceId: string, event: string, meta: Record<string, unknown>, binary: Buffer): void;

  forget(deviceId: string): void;
}

export type DeviceOwnerLookup = (deviceId: string) => string | null;

export function createPanelBridge(io: Server, history: PanelHistory, getDeviceOwner: DeviceOwnerLookup): PanelBridge {
  const ownerCache = new Map<string, string | null>();

  const metaSentFor = new Map<string, number>();
  const META_TTL_MS = 5 * 60 * 1000;
  const META_MAX = 2048;

  const pruneMetaSentFor = (): void => {
    const cutoff = Date.now() - META_TTL_MS;
    for (const [k, at] of metaSentFor) if (at < cutoff) metaSentFor.delete(k);
    if (metaSentFor.size > META_MAX) {
      const byAge = [...metaSentFor.entries()].sort((a, b) => a[1] - b[1]);
      for (let i = 0; i < byAge.length - META_MAX / 2; i++) metaSentFor.delete(byAge[i][0]);
    }
  };

  const resolveOwner = (deviceId: string): string | null => {
    if (ownerCache.has(deviceId)) return ownerCache.get(deviceId) ?? null;
    const owner = getDeviceOwner(deviceId);
    ownerCache.set(deviceId, owner);
    return owner;
  };

  const forget = (deviceId: string): void => {
    ownerCache.delete(deviceId);
  };

  const emit = (deviceId: string, event: string, data: Record<string, unknown>, binary?: Buffer): void => {
    const owner = resolveOwner(deviceId);
    const payload: Record<string, unknown> = { id: deviceId, ...data };
    const rooms = owner ? ['admin', `user:${owner}`] : ['admin'];

    if (history && !binary && isReplayableEvent(event)) {
      payload.seq = history.record(rooms, event, payload);
    }

    if (owner) {
      io.to('admin').to(`user:${owner}`).emit(event, payload, binary);
    } else {
      io.to('admin').emit(event, payload, binary);
    }
  };

  return {
    relayStream(session, seq, payload, frameMeta) {
      const sessionKey = `${session.deviceId}:${session.streamId}`;
      const isFirstFrame = !metaSentFor.has(sessionKey);
      if (isFirstFrame) {
        if (metaSentFor.size >= META_MAX) pruneMetaSentFor();
        metaSentFor.set(sessionKey, Date.now());
      }

      const isEnd = (frameMeta?.flags ?? 0) & 0x04 || seq < 0;
      if (isEnd) metaSentFor.delete(sessionKey);
      const baseMeta = isFirstFrame ? session.meta : { codec: session.meta.codec };

      const meta = { ...baseMeta, ...frameMeta };
      emit(
        session.deviceId,
        'client:stream',
        { kind: session.kind, seq, ...meta, transferId: session.streamId },
        payload,
      );
    },
    broadcast(deviceId, event, data, binary) {
      emit(deviceId, event, data, binary);
    },
    broadcastBinary(deviceId, event, meta, binary) {
      emit(deviceId, event, meta, binary);
    },
    forget,
  };
}
