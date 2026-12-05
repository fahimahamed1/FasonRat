import { useEffect, useState, useCallback, useRef } from 'react';
import { clientsApi } from '../api';

interface CacheEntry {
  data: unknown;
  timestamp: number;
}

const pageCache = new Map<string, CacheEntry>();

export function invalidatePageCache(clientId?: string, page?: string): void {
  if (!clientId) {
    pageCache.clear();
    return;
  }
  if (!page) {
    for (const key of pageCache.keys()) {
      if (key.startsWith(`${clientId}:`)) pageCache.delete(key);
    }
    return;
  }
  pageCache.delete(`${clientId}:${page}`);
}

interface UseDeviceSnapshotOptions<T> {
  clientId: string;
  page: string;
  extractData: (data: Record<string, unknown>) => T;
  defaultValue: T;
  staleTimeMs?: number;
}

export interface UseDeviceSnapshot<T> {
  data: T;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  lastUpdated: number | null;
  clearData: () => void;
}

export function useDeviceSnapshot<T>({
  clientId,
  page,
  extractData,
  defaultValue,
  staleTimeMs = 15000,
}: UseDeviceSnapshotOptions<T>): UseDeviceSnapshot<T> {
  const cacheKey = `${clientId}:${page}`;
  const [data, setData] = useState<T>(() => {
    const cached = pageCache.get(cacheKey);
    return cached ? (cached.data as T) : defaultValue;
  });
  const [loading, setLoading] = useState(() => !pageCache.has(cacheKey));
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(() => pageCache.get(cacheKey)?.timestamp ?? null);
  const abortRef = useRef<AbortController | null>(null);
  const extractRef = useRef(extractData);
  extractRef.current = extractData;
  const defaultValueRef = useRef(defaultValue);

  const refresh = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const showSpinner = !pageCache.has(cacheKey);
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const res = await clientsApi.getPage(clientId, page, controller.signal);
      if (controller.signal.aborted) return;
      if (res.data.success) {
        const extracted = extractRef.current(res.data.data as Record<string, unknown>);
        setData(extracted);
        const now = Date.now();
        setLastUpdated(now);
        pageCache.set(cacheKey, { data: extracted, timestamp: now });
      } else {
        setError(res.data.error || 'Failed to load data');
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to load data');
    }
    if (!controller.signal.aborted) setLoading(false);
  }, [clientId, page, cacheKey]);

  useEffect(() => {
    const cached = pageCache.get(cacheKey);
    setData(cached ? (cached.data as T) : defaultValueRef.current);
    setError(null);
    setLastUpdated(cached?.timestamp ?? null);
    setLoading(!cached);
    refresh();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [cacheKey, refresh, staleTimeMs]);

  const clearData = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    clientsApi.clearPage(clientId, page).catch(() => {});
    pageCache.delete(cacheKey);
    setData(defaultValue);
    setError(null);
    setLastUpdated(null);
  }, [cacheKey, clientId, page, defaultValue]);

  return { data, loading, error, refresh, lastUpdated, clearData };
}
