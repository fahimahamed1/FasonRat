import type { CommandHandler } from '../dispatcher.js';
import { insertLocation, type LocationInput } from '../../../../modules/devices/location-repository.js';
import { getDb } from '../../../../db/client.js';
import { clients } from '../../../../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { addLog } from '../../../../shared/audit/index.js';
import { toIso } from './_shared.js';

const LAST_SEEN_THROTTLE_MS = 30_000;

const TRACKER_TTL_MS = 10 * 60 * 1000;
const TRACKER_PRUNE_INTERVAL_MS = 5 * 60 * 1000;

const lastSeenWriteTracker = new Map<string, number>();

function pruneStaleTrackers(): void {
  const now = Date.now();
  for (const [k, t] of lastSeenWriteTracker) {
    if (now - t > TRACKER_TTL_MS) lastSeenWriteTracker.delete(k);
  }
}

setInterval(pruneStaleTrackers, TRACKER_PRUNE_INTERVAL_MS).unref();

export function forgetDeviceLocationTracker(deviceId: string): void {
  lastSeenWriteTracker.delete(deviceId);
}

function touchLastSeen(deviceId: string): void {
  const now = Date.now();
  const last = lastSeenWriteTracker.get(deviceId) ?? 0;
  if (now - last < LAST_SEEN_THROTTLE_MS) return;
  lastSeenWriteTracker.set(deviceId, now);
  try {
    getDb().update(clients).set({ lastSeen: new Date() }).where(eq(clients.id, deviceId)).run();
  } catch {}
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function buildFix(data: Record<string, unknown>, lat: number, lng: number): LocationInput {
  const fixTime = new Date(toIso(data.timestamp));
  return {
    latitude: lat,
    longitude: lng,
    ...(data.accuracy != null ? { accuracy: Number(data.accuracy) } : {}),
    ...(data.speed != null ? { speed: Number(data.speed) } : {}),
    ...(data.provider != null ? { provider: String(data.provider) } : {}),
    ...(data.altitude != null ? { altitude: Number(data.altitude) } : {}),
    ...(data.bearing != null ? { bearing: Number(data.bearing) } : {}),
    ...(data.isMock === true ? { isMock: true } : {}),
    fixTime: Number.isNaN(fixTime.getTime()) ? new Date() : fixTime,
  };
}

function toApi(fix: LocationInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracy ?? undefined,
    speed: fix.speed ?? undefined,
    provider: fix.provider ?? undefined,
    time: fix.fixTime.toISOString(),
    altitude: fix.altitude ?? undefined,
    bearing: fix.bearing ?? undefined,
  };
  if (fix.isMock === true) out.isMock = true;
  return out;
}

export const location: CommandHandler = {
  type: 'location',
  async handle(req, _link, ctx) {
    if (!['get', 'status', 'stream_start', 'stream_stop'].includes(req.action ?? '')) return;
    const data = req.data ?? {};

    if (req.action === 'status') {
      const streaming = data.streaming === true;

      ctx.replyCommand(req.id ?? '', streaming ? 'Streaming' : 'Idle');
      ctx.broadcastTyped('location', 'status', { streaming, intervalMs: data.intervalMs });
      return;
    }

    if (req.action === 'stream_start') {
      const streaming = data.streaming === true;
      ctx.replyCommand(req.id ?? '', streaming ? 'Stream started' : 'Stream failed');
      ctx.broadcastTyped('location', 'stream_start', { streaming, intervalMs: data.intervalMs });
      if (!streaming) {
        ctx.broadcastTyped('location', 'error', {
          error: 'Location stream start failed (permission denied or location off)',
          originalAction: 'stream_start',
          ok: false,
        });
      }
      return;
    }

    if (req.action === 'stream_stop') {
      const streaming = data.streaming === true;
      ctx.replyCommand(req.id ?? '', streaming ? 'Stream stop failed' : 'Stream stopped');

      ctx.broadcastTyped('location', 'stream_stop', { streaming, intervalMs: data.intervalMs });
      if (streaming) {
        ctx.broadcastTyped('location', 'error', {
          error: 'Failed to stop location stream',
          originalAction: 'stream_stop',
          ok: false,
        });
      }
      return;
    }

    if (data.enabled === false || (data.latitude === undefined && data.longitude === undefined)) {
      ctx.replyCommand(req.id ?? '', String(data.error ?? 'No location'));
      ctx.broadcastTyped('location', 'error', {
        error: String(data.error ?? 'No location'),
        originalAction: 'get',
        ok: false,
      });
      return;
    }
    const lat = Number(data.latitude);
    const lng = Number(data.longitude);
    if (!isValidCoord(lat, lng)) {
      ctx.replyCommand(req.id ?? '', 'Invalid coordinates');
      ctx.broadcastTyped('location', 'error', {
        error: `Invalid coordinates: ${lat}, ${lng}`,
        originalAction: 'get',
        ok: false,
      });
      return;
    }
    const fix = buildFix(data, lat, lng);
    insertLocation(ctx.deviceId, fix);
    touchLastSeen(ctx.deviceId);
    addLog('DATA', 'GPS', `Location from ${ctx.deviceId}`, JSON.stringify({ lat, lng }));
    ctx.replyCommand(req.id ?? '', `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    ctx.broadcastTyped('location', 'fix', toApi(fix));
  },
  async onEvent(env, _link, ctx) {
    if (env.action !== 'stream') return;
    const data = env.data ?? {};
    const lat = Number(data.latitude);
    const lng = Number(data.longitude);
    if (!isValidCoord(lat, lng)) {
      if (data.error)
        ctx.broadcastTyped('location', 'error', { error: String(data.error), originalAction: 'stream', ok: false });
      return;
    }
    const fix = buildFix(data, lat, lng);
    insertLocation(ctx.deviceId, fix);
    touchLastSeen(ctx.deviceId);
    ctx.broadcastTyped('location', 'stream', toApi(fix));
  },
};
