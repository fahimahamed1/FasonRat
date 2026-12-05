import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { transportMetrics } from '../../core/socket/metrics.js';
import { safeEqualSecret } from '../../shared/utils/index.js';
import { env } from '../../config/index.js';

export function generatePrometheusMetrics(): string {
  const snapshot = transportMetrics.snapshot();
  const mem = process.memoryUsage();
  const uptime = process.uptime();

  const lines: string[] = [];

  const metrics: Array<{ name: string; help: string; type: 'counter' | 'gauge'; value: number }> = [
    {
      name: 'fasonrat_frames_sent_total',
      help: 'Total binary frames sent to devices',
      type: 'counter',
      value: snapshot.frames.sent,
    },
    {
      name: 'fasonrat_frames_received_total',
      help: 'Total binary frames received from devices',
      type: 'counter',
      value: snapshot.frames.received,
    },
    {
      name: 'fasonrat_frames_corrupt_total',
      help: 'Total corrupt/malformed frames dropped',
      type: 'counter',
      value: snapshot.frames.corrupt,
    },
    {
      name: 'fasonrat_bytes_sent_total',
      help: 'Total bytes sent to devices',
      type: 'counter',
      value: snapshot.bytes.sent,
    },
    {
      name: 'fasonrat_bytes_received_total',
      help: 'Total bytes received from devices',
      type: 'counter',
      value: snapshot.bytes.received,
    },
    {
      name: 'fasonrat_streams_active',
      help: 'Currently active live streams',
      type: 'gauge',
      value: snapshot.streams.active,
    },
    {
      name: 'fasonrat_stale_stream_frames_total',
      help: 'Total frames received for retired/unknown streams',
      type: 'counter',
      value: snapshot.streams.staleStreamFrames,
    },
    {
      name: 'fasonrat_streams_ended_total',
      help: 'Total live streams that completed (FLAG_END)',
      type: 'counter',
      value: snapshot.streams.ended,
    },
    {
      name: 'fasonrat_commands_sent_total',
      help: 'Total commands sent to devices',
      type: 'counter',
      value: snapshot.commands.sent,
    },
    {
      name: 'fasonrat_commands_acked_total',
      help: 'Total commands acknowledged (delivered)',
      type: 'counter',
      value: snapshot.commands.acked,
    },
    {
      name: 'fasonrat_commands_responded_total',
      help: 'Total commands responded to',
      type: 'counter',
      value: snapshot.commands.responded,
    },
    {
      name: 'fasonrat_commands_failed_total',
      help: 'Total commands that failed',
      type: 'counter',
      value: snapshot.commands.failed,
    },
    {
      name: 'fasonrat_panel_replays_total',
      help: 'Total panel event replays on reconnect',
      type: 'counter',
      value: snapshot.panel.replays,
    },
    {
      name: 'fasonrat_panel_resyncs_total',
      help: 'Total panel resyncs (gap in event history)',
      type: 'counter',
      value: snapshot.panel.resyncs,
    },
    {
      name: 'fasonrat_panel_recorded_events_total',
      help: 'Total panel events recorded for replay',
      type: 'counter',
      value: snapshot.panel.recordedEvents,
    },
    {
      name: 'fasonrat_process_uptime_seconds',
      help: 'Process uptime in seconds',
      type: 'gauge',
      value: Math.floor(uptime),
    },
    {
      name: 'fasonrat_process_memory_heap_used_bytes',
      help: 'V8 heap used (bytes)',
      type: 'gauge',
      value: mem.heapUsed,
    },
    {
      name: 'fasonrat_process_memory_heap_total_bytes',
      help: 'V8 heap total (bytes)',
      type: 'gauge',
      value: mem.heapTotal,
    },
    { name: 'fasonrat_process_memory_rss_bytes', help: 'Resident set size (bytes)', type: 'gauge', value: mem.rss },
  ];

  for (const m of metrics) {
    lines.push(`# HELP ${m.name} ${m.help}`);
    lines.push(`# TYPE ${m.name} ${m.type}`);
    lines.push(`${m.name} ${m.value}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function registerMetricsEndpoint(app: FastifyInstance): void {
  app.get(
    '/metrics',
    {
      schema: {
        tags: ['health'],
        summary: 'Prometheus metrics',
        description:
          'Exposes transport, command and process metrics in Prometheus text format. When METRICS_TOKEN is configured, requires an Authorization: Bearer header.',
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const expectedToken = env.metricsToken;
      if (expectedToken) {
        const authHeader = request.headers.authorization;
        const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
        if (!token || !safeEqualSecret(token, expectedToken)) {
          reply.code(401).send({ success: false, error: 'Unauthorized' });
          return;
        }
      }

      reply.type('text/plain; version=0.0.4; charset=utf-8').send(generatePrometheusMetrics());
    },
  );
}
