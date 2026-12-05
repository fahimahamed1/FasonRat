import type { FastifyRequest, FastifyReply } from 'fastify';
import { getLogs, getLogStats, clearLogs } from './logs-repository.js';

export async function getLogsHandler(request: FastifyRequest, _reply: FastifyReply) {
  const query = request.query as {
    type?: string;
    category?: string;
    search?: string;
    limit?: string;
    offset?: string;
  };

  const rawLimit = query.limit != null ? parseInt(query.limit, 10) : 100;
  const limit = Number.isFinite(rawLimit) ? Math.min(rawLimit, 1000) : 100;
  const rawOffset = query.offset != null ? parseInt(query.offset, 10) : 0;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
  const data = getLogs({
    type: query.type,
    category: query.category,
    search: query.search,
    limit,
    offset,
  });
  return { success: true, data };
}

export async function getLogStatsHandler(_request: FastifyRequest, _reply: FastifyReply) {
  const data = getLogStats();
  return { success: true, data };
}

export async function clearLogsHandler(_request: FastifyRequest, _reply: FastifyReply) {
  clearLogs();
  return { success: true, message: 'Logs cleared' };
}
