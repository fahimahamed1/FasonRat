const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
const MAX_BUCKETS = 10_000;

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function rateLimitOk(key: string, max: number = MAX_PER_WINDOW, windowMs: number = WINDOW_MS): boolean {
  if (max <= 0) return false;
  if (windowMs <= 0) return true;

  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) evictOldest();
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= max) return false;
  existing.count++;
  return true;
}

function evictOldest(): void {
  let oldestKey: string | null = null;
  let oldestReset = Infinity;
  for (const [k, b] of buckets) {
    if (b.resetAt < oldestReset) {
      oldestReset = b.resetAt;
      oldestKey = k;
    }
  }
  if (oldestKey) buckets.delete(oldestKey);
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(k);
  }
}, 60_000).unref();
