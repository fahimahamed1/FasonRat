import type { Link } from '../../envelope/link.js';
import type { PanelBridge } from '../../panel-bridge.js';
import { parseFrame, FLAG_DATA, FLAG_END, FLAG_KEYFRAME } from './frame.js';
import { isStream } from './stream-session.js';
import { transportMetrics } from '../../metrics.js';
import { log } from '../../../../shared/logger/index.js';

export type StreamKind = 'camera_stream' | 'mic_stream' | 'hvnc_stream';

export interface StreamSession {
  connId: string;
  deviceId: string;
  streamId: number;
  link: Link | null;
  kind: StreamKind;
  meta: Record<string, unknown>;
  startedAt: number;

  framesRelayed: number;
  bytesRelayed: number;
  keyframesRelayed: number;
  lastFrameAt: number;
}

const RETIRE_TTL = 120_000;
const MAX_SESSIONS = 256;

export class StreamRegistry {
  private sessions = new Map<string, StreamSession>();
  private retiredStreams = new Map<string, number>();
  private unknownWarnAt = new Map<string, number>();
  private panel!: PanelBridge;

  private static key(connId: string, streamId: number): string {
    return `${connId}:${streamId}`;
  }

  private retire(deviceId: string, streamId: number): void {
    this.retiredStreams.set(`${deviceId}:${streamId}`, Date.now());
    if (this.retiredStreams.size > 512) this.pruneMap(this.retiredStreams, RETIRE_TTL);
  }

  private notifyPanelStreamEnd(session: StreamSession): void {
    if (!this.panel) return;

    this.panel.broadcast(
      session.deviceId,
      'client:stream',
      {
        id: session.deviceId,
        kind: session.kind,
        seq: -1,
        transferId: session.streamId,
        ended: true,
        flags: FLAG_END,
      },
      Buffer.alloc(0),
    );
  }

  private isRetired(deviceId: string, streamId: number): boolean {
    const key = `${deviceId}:${streamId}`;
    const at = this.retiredStreams.get(key);
    if (at === undefined) return false;
    if (Date.now() - at > RETIRE_TTL) {
      this.retiredStreams.delete(key);
      return false;
    }
    return true;
  }

  private pruneMap<T extends number | { at: number }>(map: Map<string, T>, ttl: number): void {
    const now = Date.now();
    for (const [k, v] of map) {
      const at = typeof v === 'number' ? v : v.at;
      if (now - at > ttl) map.delete(k);
    }
  }

  setPanel(panel: PanelBridge): void {
    this.panel = panel;
  }

  registerStream(
    connId: string,
    deviceId: string,
    streamId: number,
    kind: StreamKind,
    meta: Record<string, unknown> = {},
    link?: Link,
  ): boolean {
    const key = StreamRegistry.key(connId, streamId);
    const existing = this.sessions.get(key);
    if (existing && existing.kind === kind) {
      existing.link = link ?? existing.link;
      existing.meta = meta;
      existing.startedAt = Date.now();
      return false;
    }

    for (const [k, session] of this.sessions) {
      if (session.deviceId === deviceId && session.kind === kind) {
        this.retire(session.deviceId, session.streamId);
        this.notifyPanelStreamEnd(session);
        this.sessions.delete(k);
      }
    }

    if (existing && existing.kind !== kind) {
      this.retire(existing.deviceId, existing.streamId);
      this.notifyPanelStreamEnd(existing);
      this.sessions.delete(key);
    }
    if (this.sessions.size >= MAX_SESSIONS) {
      let oldestKey: string | null = null;
      let oldestAt = Number.POSITIVE_INFINITY;
      for (const [k, s] of this.sessions) {
        const at = s.lastFrameAt || s.startedAt;
        if (at < oldestAt) {
          oldestAt = at;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        const old = this.sessions.get(oldestKey);
        if (old) {
          this.retire(old.deviceId, old.streamId);
          this.notifyPanelStreamEnd(old);
        }
        this.sessions.delete(oldestKey);
        log.warn(`Stream registry full; evicted oldest session for ${old?.deviceId ?? 'unknown'}`);
      }
    }
    this.sessions.set(key, {
      connId,
      deviceId,
      streamId,
      link: link ?? null,
      kind,
      meta,
      startedAt: Date.now(),
      framesRelayed: 0,
      bytesRelayed: 0,
      keyframesRelayed: 0,
      lastFrameAt: 0,
    });
    return true;
  }

  abortStream(deviceId: string, kind?: StreamKind): number {
    let count = 0;
    for (const [key, session] of this.sessions) {
      if (session.deviceId !== deviceId) continue;
      if (kind && session.kind !== kind) continue;
      this.retire(session.deviceId, session.streamId);
      this.notifyPanelStreamEnd(session);
      this.sessions.delete(key);
      count++;
    }
    if (count > 0) log.info(`Aborted ${count} stream(s) for ${deviceId}`);
    return count;
  }

  handleFrame(connId: string, deviceId: string, frame: Buffer, link: Link): void {
    const parsed = parseFrame(frame);
    if (!parsed) {
      transportMetrics.bump('corruptFrames');
      log.warn(`Malformed frame from ${deviceId}`);
      return;
    }
    const { streamId, seq, flags, payload } = parsed;
    const session = this.sessions.get(StreamRegistry.key(connId, streamId));
    if (!session) {
      if (this.isRetired(deviceId, streamId)) {
        transportMetrics.bump('staleStreamFrames');
        return;
      }
      const warnKey = `${deviceId}:${streamId}`;
      const now = Date.now();
      if (now - (this.unknownWarnAt.get(warnKey) ?? 0) > 30_000) {
        this.unknownWarnAt.set(warnKey, now);
        if (this.unknownWarnAt.size > 512) this.pruneMap(this.unknownWarnAt, RETIRE_TTL);
        log.warn(`Frame for unknown stream ${streamId} from ${deviceId}`);
      }
      return;
    }

    if (!isStream(session.kind)) return;

    session.link = link;
    session.lastFrameAt = Date.now();
    transportMetrics.bump('framesReceived');
    transportMetrics.bump('bytesReceived', payload.length);

    if (flags & FLAG_DATA) {
      session.framesRelayed++;
      session.bytesRelayed += payload.length;
      const wireFlags = parsed.flags;
      if (wireFlags & FLAG_KEYFRAME) session.keyframesRelayed++;
      this.panel.relayStream(session, seq, payload, {
        ptsUs: parsed.ptsUs,
        generation: parsed.generation,
        flags: parsed.flags,
      });
    }
    if (flags & FLAG_END) {
      if (!(flags & FLAG_DATA)) this.notifyPanelStreamEnd(session);
      this.retire(deviceId, streamId);
      this.sessions.delete(StreamRegistry.key(connId, streamId));
      transportMetrics.bump('streamsEnded');
    }
  }

  abortAllForConnection(connId: string): number {
    let count = 0;
    for (const [key, session] of this.sessions) {
      if (session.connId !== connId) continue;
      this.retire(session.deviceId, session.streamId);
      this.notifyPanelStreamEnd(session);
      this.sessions.delete(key);
      count++;
    }
    return count;
  }

  abortAllForDevice(deviceId: string): number {
    return this.abortStream(deviceId);
  }

  cleanupStale(staleMs: number = 10 * 60 * 1000): number {
    const cutoff = Date.now() - staleMs;
    let count = 0;
    for (const [key, session] of this.sessions) {
      const lastActivity = session.lastFrameAt || session.startedAt;
      if (lastActivity < cutoff) {
        this.retire(session.deviceId, session.streamId);
        this.notifyPanelStreamEnd(session);
        this.sessions.delete(key);
        count++;
      }
    }
    return count;
  }

  activeSnapshot(): Array<{
    deviceId: string;
    transferId: number;
    kind: string;
    startedAt: number;
    framesRelayed: number;
    bytesRelayed: number;
    keyframesRelayed: number;
    lastFrameAt: number;
    fps: number;
  }> {
    const now = Date.now();
    return Array.from(this.sessions.values()).map((s) => {
      const elapsedSec = Math.max(0.001, (now - s.startedAt) / 1000);
      return {
        deviceId: s.deviceId,
        transferId: s.streamId,
        kind: s.kind,
        startedAt: s.startedAt,
        framesRelayed: s.framesRelayed,
        bytesRelayed: s.bytesRelayed,
        keyframesRelayed: s.keyframesRelayed,
        lastFrameAt: s.lastFrameAt,
        fps: Math.round(s.framesRelayed / elapsedSec),
      };
    });
  }
}
