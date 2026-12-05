import type { FastifyRequest, FastifyReply } from 'fastify';
import { eq, desc, count, gte, and } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { clients, logs, user as userTable } from '../../db/schema/index.js';
import { getRequestUser } from '../../core/auth/index.js';
import { formatClient } from '../devices/device-service.js';

export async function getDashboard(request: FastifyRequest, _reply: FastifyReply) {
  const user = getRequestUser(request);
  const d = getDb();
  const ownerFilter = user.role === 'admin' ? undefined : eq(clients.ownerId, user.userId);
  const onlineClients = d
    .select()
    .from(clients)
    .where(ownerFilter ? and(eq(clients.online, true), ownerFilter) : eq(clients.online, true))
    .orderBy(desc(clients.lastSeen))
    .all();
  const offlineClients = d
    .select()
    .from(clients)
    .where(ownerFilter ? and(eq(clients.online, false), ownerFilter) : eq(clients.online, false))
    .orderBy(desc(clients.lastSeen))
    .all();
  const totalLogsResult = d.select({ count: count() }).from(logs).get();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayLogsResult = d.select({ count: count() }).from(logs).where(gte(logs.createdAt, todayStart)).get();
  const memoryUsage = process.memoryUsage();
  const uptime = process.uptime();
  const isAdmin = user.role === 'admin';
  return {
    success: true,
    data: {
      onlineClients: onlineClients.map(formatClient),
      offlineClients: offlineClients.map(formatClient),
      stats: {
        totalClients: onlineClients.length + offlineClients.length,
        onlineClients: onlineClients.length,
        offlineClients: offlineClients.length,
        totalLogs: isAdmin ? (totalLogsResult?.count ?? 0) : undefined,
        todayLogs: isAdmin ? (todayLogsResult?.count ?? 0) : undefined,
        totalUsers: isAdmin ? (d.select({ count: count() }).from(userTable).get()?.count ?? 0) : undefined,
        totalAdmins: isAdmin
          ? (d.select({ count: count() }).from(userTable).where(eq(userTable.role, 'admin')).get()?.count ?? 0)
          : undefined,
        uptime: Math.floor(uptime),
        memoryUsage: Math.round(memoryUsage.heapUsed / 1024 / 1024),
      },
    },
  };
}
