import { logs } from '../../db/schema/index.js';
import { getDb } from '../../db/client.js';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG' | string;
type LogCategory = 'SYSTEM' | 'AUTH' | 'DEVICE' | 'BUILD' | string;

interface LogEntry {
  type: LogLevel;
  category: LogCategory;
  message: string;
  details?: string | null;
}

let writing = false;

function logWriteError(phase: string, err: unknown): void {
  if (writing) return;
  writing = true;
  try {
    console.error(`[audit] ${phase} failed:`, err);
  } finally {
    writing = false;
  }
}

export function addLog(type: LogLevel, category: LogCategory, message: string, details?: string): void {
  try {
    getDb()
      .insert(logs)
      .values({ type, category, message, details: details ?? null })
      .run();
  } catch (err) {
    logWriteError('addLog', err);
  }
}

export function addLogBatch(entries: LogEntry[]): void {
  if (entries.length === 0) return;
  try {
    getDb()
      .insert(logs)
      .values(
        entries.map((e) => ({ type: e.type, category: e.category, message: e.message, details: e.details ?? null })),
      )
      .run();
  } catch (err) {
    logWriteError('addLogBatch', err);
  }
}

const BUFFER_MAX = 50;
const FLUSH_INTERVAL_MS = 2000;
const buffer: LogEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(): void {
  if (flushTimer != null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushBuffer();
  }, FLUSH_INTERVAL_MS);
  flushTimer.unref?.();
}

function flushBuffer(): void {
  if (buffer.length === 0) return;
  addLogBatch(buffer.splice(0));
}

export function addLogBuffered(type: LogLevel, category: LogCategory, message: string, details?: string): void {
  buffer.push({ type, category, message, details: details ?? null });
  if (buffer.length >= BUFFER_MAX) flushBuffer();
  else scheduleFlush();
}

export function flushLogBuffer(): void {
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flushBuffer();
}
