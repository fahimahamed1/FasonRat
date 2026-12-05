import type { FastifyRequest, FastifyReply } from 'fastify';
import { eq, count, gte, and } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clients, logs } from '../../db/schema/index.js';
import { getRequestUser } from '../../core/auth/index.js';
import { socketService } from '../../core/socket/socket-service.js';

export async function getStats(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const d = getDb();
  const ownerFilter = user.role === 'admin' ? undefined : eq(clients.ownerId, user.userId);
  const isAdmin = user.role === 'admin';
  const onlineClients =
    d
      .select({ count: count() })
      .from(clients)
      .where(ownerFilter ? and(eq(clients.online, true), ownerFilter) : eq(clients.online, true))
      .get()?.count ?? 0;
  const offlineClients =
    d
      .select({ count: count() })
      .from(clients)
      .where(ownerFilter ? and(eq(clients.online, false), ownerFilter) : eq(clients.online, false))
      .get()?.count ?? 0;
  const totalLogs = isAdmin ? (d.select({ count: count() }).from(logs).get()?.count ?? 0) : undefined;
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayLogs = isAdmin
    ? (d.select({ count: count() }).from(logs).where(gte(logs.createdAt, todayStart)).get()?.count ?? 0)
    : undefined;
  const memoryUsage = process.memoryUsage();
  return {
    success: true,
    data: {
      clients: {
        online: onlineClients,
        offline: offlineClients,
        total: onlineClients + offlineClients,
      },
      logs: {
        total: totalLogs,
        today: todayLogs,
      },
      system: {
        uptime: Math.floor(process.uptime()),
        memoryUsage: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        memoryTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        rss: Math.round(memoryUsage.rss / 1024 / 1024),
        nodeVersion: isAdmin ? process.version : undefined,
        platform: isAdmin ? process.platform : undefined,
      },
    },
  };
}

export async function getTransportStats(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const snapshot = socketService.getTransportSnapshot();
  const isAdmin = user.role === 'admin';

  const activeList = isAdmin
    ? snapshot.streams.activeList
    : snapshot.streams.activeList.filter((t) => socketService.getDeviceOwnerIdCached(t.deviceId) === user.userId);
  return {
    success: true,
    data: {
      frames: snapshot.frames,
      bytes: snapshot.bytes,
      streams: {
        active: activeList.length,
        activeList,
        staleStreamFrames: snapshot.streams.staleStreamFrames,
      },
      commands: snapshot.commands,
      panel: snapshot.panel,
      since: snapshot.startedAt,
    },
  };
}
