export function formatBytes(bytes: unknown): string {
  const num = typeof bytes === 'number' ? bytes : Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(num) / Math.log(k)), sizes.length - 1);
  return parseFloat((num / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function safeNum(val: unknown, fallback: number = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatTime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}

export function timeAgo(timestamp: number | null): string {
  if (!timestamp) return '';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 0) return 'just now';
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const PERM_DENIED_TOKENS = new Set(['permission denied', 'unavailable', 'n/a', '']);

export function isPermDenied(value: unknown): boolean {
  if (value == null) return true;
  const s = String(value).toLowerCase().trim();
  return PERM_DENIED_TOKENS.has(s);
}

export function formatVoltage(mv: number | null | undefined): string {
  if (mv == null || !Number.isFinite(mv) || mv <= 0) return 'N/A';
  return `${(mv / 1000).toFixed(2)}V`;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function getErrorMessage(err: unknown, fallback = 'Request failed'): string {
  // Server-provided messages must win over the generic axios Error text
  // ("Request failed with status code 429"), so users see the real reason.
  const e = err as { response?: { data?: { error?: string; message?: string } }; message?: string };
  const serverMessage = e?.response?.data?.error || e?.response?.data?.message;
  if (serverMessage) return serverMessage;
  if (err instanceof Error && err.message) return err.message;
  return e?.message || fallback;
}
