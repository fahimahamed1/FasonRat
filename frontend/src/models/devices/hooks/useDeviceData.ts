import { useEffect, useState, useCallback, useRef } from 'react';
import { clientsApi } from '../api';
import { onTypedEvent } from '@/lib/socket-client';
import { useDeviceCommand, type CommandState } from './useDeviceCommand';

interface CacheEntry {
  data: unknown;
  timestamp: number;
}
const pageCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

export function invalidateDataCache(clientId?: string, page?: string): void {
  if (!clientId) {
    pageCache.clear();
    return;
  }
  if (!page) {
    for (const k of pageCache.keys()) if (k.startsWith(`${clientId}:`)) pageCache.delete(k);
    return;
  }
  pageCache.delete(`${clientId}:${page}`);
}

interface UseDeviceDataOptions<TState, TPayload = Record<string, unknown>> {
  clientId: string;
  page: string;
  eventName: string;
  extractSnapshot: (data: Record<string, unknown>) => TState;
  initialValue: TState;
  reducer: (state: TState, payload: TPayload) => TState;
  staleTimeMs?: number;
  skipRefreshOnActions?: ReadonlySet<string>;
}

export interface UseDeviceData<TState> {
  data: TState;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  lastUpdated: number | null;
  clearData: () => void;
  send: (type: string, action: string, params?: Record<string, unknown>) => Promise<string>;
  commandStatus: CommandState;
  commandSummary: string | null;
  commandId: string | null;

  lastAction: string | null;
}

export function useDeviceData<TState, TPayload = Record<string, unknown>>({
  clientId,
  page,
  eventName,
  extractSnapshot,
  initialValue,
  reducer,
  staleTimeMs = 15000,
  skipRefreshOnActions,
}: UseDeviceDataOptions<TState, TPayload>): UseDeviceData<TState> {
  const cacheKey = `${clientId}:${page}`;
  const [data, setData] = useState<TState>(() => {
    const cached = pageCache.get(cacheKey);
    return cached ? (cached.data as TState) : initialValue;
  });
  const [loading, setLoading] = useState(() => !pageCache.has(cacheKey));
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(() => pageCache.get(cacheKey)?.timestamp ?? null);
  const abortRef = useRef<AbortController | null>(null);
  const extractRef = useRef(extractSnapshot);
  extractRef.current = extractSnapshot;
  const reducerRef = useRef(reducer);
  reducerRef.current = reducer;
  const refreshCounterRef = useRef(0);
  const lastActionRef = useRef<string | null>(null);
  const skipActionsRef = useRef(skipRefreshOnActions);
  skipActionsRef.current = skipRefreshOnActions;
  const initialValueRef = useRef(initialValue);

  const lastEventSeqRef = useRef(0);
  const refreshStartSeqRef = useRef(0);

  const refresh = useCallback(async () => {
    const myId = ++refreshCounterRef.current;
    refreshStartSeqRef.current = lastEventSeqRef.current;
    const existing = inflight.get(cacheKey);
    if (existing) {
      try {
        await existing;
      } catch {}
      if (myId !== refreshCounterRef.current) return;
    }
    const controller = new AbortController();
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = controller;
    if (!pageCache.has(cacheKey)) setLoading(true);
    setError(null);
    const promise = (async () => {
      const res = await clientsApi.getPage(clientId, page, controller.signal);
      if (controller.signal.aborted || myId !== refreshCounterRef.current) return null;
      if (res.data.success) {
        const extracted = extractRef.current(res.data.data as Record<string, unknown>);
        if (lastEventSeqRef.current !== refreshStartSeqRef.current) {
          return extracted;
        }
        setData(extracted);
        const now = Date.now();
        setLastUpdated(now);
        pageCache.set(cacheKey, { data: extracted, timestamp: now });
        return extracted;
      }
      setError(res.data.error || 'Failed to load data');
      return null;
    })();
    inflight.set(cacheKey, promise);
    try {
      await promise;
    } catch (err) {
      if (controller.signal.aborted || myId !== refreshCounterRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
    }
    if (!controller.signal.aborted && myId === refreshCounterRef.current) setLoading(false);
  }, [clientId, page, cacheKey]);

  useEffect(() => {
    const cached = pageCache.get(cacheKey);
    setData(cached ? (cached.data as TState) : initialValueRef.current);
    setError(null);
    setLastUpdated(cached?.timestamp ?? null);
    setLoading(!cached);
    refresh();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [cacheKey, refresh, staleTimeMs]);

  useEffect(() => {
    const unsub = onTypedEvent(
      eventName,
      (cid: string, payload: Record<string, unknown>) => {
        if (cid !== clientId) return;
        lastEventSeqRef.current++;
        setData((prev) => reducerRef.current(prev, payload as TPayload));
        setLastUpdated(Date.now());
        setLoading(false);
      },
      clientId,
    );
    return unsub;
  }, [clientId, eventName, cacheKey]);

  const clearData = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    clientsApi.clearPage(clientId, page).catch(() => {});
    pageCache.delete(cacheKey);
    setData(initialValue);
    setError(null);
    setLastUpdated(null);
  }, [cacheKey, clientId, page, initialValue]);

  const { send, status: commandStatus, commandSummary, commandId } = useDeviceCommand(clientId);

  const wrappedSend = useCallback(
    async (type: string, action: string, params?: Record<string, unknown>) => {
      lastActionRef.current = action;
      return send(type, action, params);
    },
    [send],
  );

  useEffect(() => {
    if (commandStatus === 'responded' || commandStatus === 'error') {
      const action = lastActionRef.current;
      const skipSet = skipActionsRef.current;
      if (action && skipSet && skipSet.has(action)) return;
      refresh();
    }
  }, [commandStatus, refresh]);

  return {
    data,
    loading,
    error,
    refresh,
    lastUpdated,
    clearData,
    send: wrappedSend,
    commandStatus,
    commandSummary,
    commandId,
    lastAction: lastActionRef.current,
  };
}

export type { CommandState };
export { useDeviceCommand };
export { useDeviceSnapshot } from './useDeviceSnapshot.js';
export { useDeviceStream } from './useDeviceStream.js';
