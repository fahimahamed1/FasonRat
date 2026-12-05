import { useState, useCallback, useEffect, useRef } from 'react';
import { clientsApi } from '../api';
import { onCommandStatus } from '@/lib/socket-client';
import type { CommandStatusPayload } from '@/shared/types';

export type CommandState = 'idle' | 'sending' | 'sent' | 'delivered' | 'responded' | 'queued' | 'error';

export interface UseDeviceCommand {
  send: (type: string, action: string, params?: Record<string, unknown>) => Promise<string>;
  status: CommandState;
  commandStatus: CommandState;
  commandSummary: string | null;
  commandId: string | null;
  reset: () => void;
}

const DELIVERED_RESET_MS = 30000;
const QUEUED_TIMEOUT_MS = 30000;
const RESPONDED_RESET_MS = 5000;
const ERROR_RESET_MS = 6000;
const HTTP_FAIL_RESET_MS = 4000;
const RATE_LIMIT_RETRY_MS = 1200;

function uuid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

export function useDeviceCommand(clientId: string): UseDeviceCommand {
  const [status, setStatus] = useState<CommandState>('idle');
  const [summary, setSummary] = useState<string | null>(null);
  const [commandId, setCommandId] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const trackedIdsRef = useRef<Set<string>>(new Set());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTimer();
    activeIdRef.current = null;
    trackedIdsRef.current.clear();
    setStatus('idle');
    setSummary(null);
    setCommandId(null);
  }, [clearTimer]);

  useEffect(() => {
    clearTimer();
    activeIdRef.current = null;
    trackedIdsRef.current.clear();
    setStatus('idle');
    setSummary(null);
    setCommandId(null);
  }, [clientId, clearTimer]);

  useEffect(() => {
    const unsub = onCommandStatus(
      (cid: string, cmdId: string, cmdStatus: string, _dataType?: string, error?: string, summ?: string) => {
        if (cid !== clientId) return;
        if (!cmdId || !trackedIdsRef.current.has(cmdId)) return;
        if (cmdStatus === 'responded' || cmdStatus === 'error' || cmdStatus === 'failed') {
          trackedIdsRef.current.delete(cmdId);
        }
        const isActive = cmdId === activeIdRef.current;
        if (cmdStatus === 'sent') {
          if (!isActive) return;
          clearTimer();
          setCommandId(cmdId);
          setStatus((prev) => (prev === 'delivered' || prev === 'responded' || prev === 'error' ? prev : 'sent'));
        } else if (cmdStatus === 'delivered') {
          if (!isActive) return;
          clearTimer();
          setCommandId(cmdId);
          setStatus((prev) => (prev === 'responded' || prev === 'error' ? prev : 'delivered'));
          timerRef.current = setTimeout(() => {
            setStatus((prev) => {
              if (prev !== 'delivered') return prev;
              setSummary(null);
              setCommandId(null);
              activeIdRef.current = null;
              return 'idle';
            });
          }, DELIVERED_RESET_MS);
        } else if (cmdStatus === 'responded') {
          clearTimer();
          setCommandId(cmdId);
          setStatus('responded');
          if (summ) setSummary(summ);
          else if (error) setSummary(error);
          activeIdRef.current = cmdId;
          timerRef.current = setTimeout(() => {
            setStatus('idle');
            setSummary(null);
            setCommandId(null);
            activeIdRef.current = null;
          }, RESPONDED_RESET_MS);
        } else if (cmdStatus === 'error' || cmdStatus === 'failed') {
          clearTimer();
          setCommandId(cmdId);
          setStatus('error');
          if (error) setSummary(error);
          else if (summ) setSummary(summ);
          activeIdRef.current = cmdId;
          timerRef.current = setTimeout(() => {
            setStatus('idle');
            setSummary(null);
            setCommandId(null);
            activeIdRef.current = null;
          }, ERROR_RESET_MS);
        }
      },
    );
    return unsub;
  }, [clientId, clearTimer]);

  const send = useCallback(
    async (type: string, action: string, params: Record<string, unknown> = {}): Promise<string> => {
      clearTimer();
      const cmdId = uuid();
      activeIdRef.current = cmdId;
      trackedIdsRef.current.add(cmdId);
      setSummary(null);
      setCommandId(cmdId);
      setStatus('sending');
      const fail = (message: string): never => {
        trackedIdsRef.current.delete(cmdId);
        setStatus('error');
        setSummary(message);
        timerRef.current = setTimeout(() => {
          setStatus('idle');
          setSummary(null);
          setCommandId(null);
          activeIdRef.current = null;
        }, HTTP_FAIL_RESET_MS);
        throw new Error(message);
      };
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await clientsApi.sendCommandWithId(clientId, cmdId, type, action, params);

          const payload = res.data?.data as { sent?: boolean; queued?: boolean; commandId?: string } | undefined;
          const sent = payload?.sent ?? false;
          const queued = payload?.queued ?? false;
          if (sent) {
            setStatus((prev) =>
              prev === 'sent' || prev === 'delivered' || prev === 'responded' || prev === 'error' ? prev : 'sending',
            );
          } else if (queued) {
            setStatus('queued');
            timerRef.current = setTimeout(() => {
              setStatus((prev) => {
                if (prev !== 'queued') return prev;
                setCommandId(null);
                activeIdRef.current = null;
                trackedIdsRef.current.delete(cmdId);
                return 'idle';
              });
            }, QUEUED_TIMEOUT_MS);
          }
          return cmdId;
        } catch (err: unknown) {
          const rateLimited = (err as { response?: { status?: number } })?.response?.status === 429;
          if (rateLimited && attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_RETRY_MS));
            continue;
          }
          fail(rateLimited ? 'Too many commands, try again shortly' : 'Command failed');
        }
      }

      return cmdId;
    },
    [clientId, clearTimer],
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return { send, status, commandStatus: status, commandSummary: summary, commandId, reset };
}

export type { CommandStatusPayload };
