import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { commands } from '../../db/schema/index.js';
import type { SessionUser } from '../../shared/types/index.js';
import { sendCommand } from '../devices/device-service.js';
import { socketService } from '../../core/socket/socket-service.js';
import { log, errMsg } from '../../shared/logger/index.js';

export interface CommandOutcome {
  ok: boolean;
  status: 'sent' | 'delivered' | 'responded' | 'failed' | 'queued' | 'timeout';
  summary: string | null;
  data: Record<string, unknown> | null;
}

const POLL_INTERVAL_MS = 700;
const DEFAULT_WAIT_MS = 12_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runDeviceCommand(
  user: SessionUser,
  deviceId: string,
  type: string,
  action: string,
  params: Record<string, unknown> = {},
  waitMs = DEFAULT_WAIT_MS,
): Promise<CommandOutcome> {
  let commandId: string;
  let resultSent = false;
  try {
    const result = sendCommand(user, deviceId, type, action, params);
    commandId = result.commandId;
    resultSent = result.sent;
  } catch (err) {
    return { ok: false, status: 'failed', summary: err instanceof Error ? err.message : String(err), data: null };
  }

  const baseSeq = socketService.currentPanelSeq();
  const queuedOnly = !resultSent;
  const deadline = Date.now() + (queuedOnly ? 3_000 : waitMs);
  let lastStatus = 'queued';
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const row = getDb()
      .select({ status: commands.status, summary: commands.responseSummary })
      .from(commands)
      .where(eq(commands.id, commandId))
      .get();
    if (!row) return { ok: false, status: 'failed', summary: 'Command was dropped', data: null };
    lastStatus = row.status;
    if (row.status === 'responded') {
      return { ok: true, status: 'responded', summary: row.summary ?? null, data: captureData(baseSeq, deviceId, type) };
    }
    if (row.status === 'failed') {
      return { ok: false, status: 'failed', summary: row.summary ?? 'Device reported an error', data: null };
    }
  }
  const finalStatus = lastStatus === 'delivered' ? 'delivered' : lastStatus === 'sent' ? 'sent' : 'queued';
  return {
    ok: false,
    status: finalStatus,
    summary: null,
    data: finalStatus === 'delivered' ? captureData(baseSeq, deviceId, type) : null,
  };
}

function captureData(baseSeq: number, deviceId: string, type: string): Record<string, unknown> | null {
  try {
    const events = socketService.getRecentPanelEvents(deviceId, baseSeq);
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (ev.event === 'client:data' && ev.payload.type === type) return ev.payload;
    }
    return null;
  } catch (err) {
    log.debug(`captureData failed: ${errMsg(err)}`);
    return null;
  }
}

export function commandOutcomeMessage(outcome: CommandOutcome, inFlight: string, queued: string, delivered: string): string {
  switch (outcome.status) {
    case 'responded':
      return outcome.summary ? `✅ ${inFlight}: ${outcome.summary}` : `✅ ${inFlight}`;
    case 'delivered':
      return `📨 ${delivered}`;
    case 'sent':
      return `📨 ${delivered}`;
    case 'queued':
      return `📴 ${queued}`;
    case 'timeout':
      return `⏱️ ${delivered}`;
    default:
      return `⚠️ ${inFlight} failed${outcome.summary ? `: ${outcome.summary}` : ''}`;
  }
}

export function safeRun(fn: () => void, label: string): void {
  try {
    fn();
  } catch (err) {
    log.warn(`telegram ${label}: ${errMsg(err)}`);
  }
}
