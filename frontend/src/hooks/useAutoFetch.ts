import { useEffect, useRef } from 'react';
import type { CommandState } from '@/models/devices/hooks';

interface UseAutoFetchOptions {
  hasData: boolean;
  commandStatus: CommandState;
  fetchFn: () => Promise<void>;
  skipOnMount?: boolean;
}

export function useAutoFetch({ hasData, commandStatus, fetchFn, skipOnMount = false }: UseAutoFetchOptions) {
  const autoFiredRef = useRef(false);

  useEffect(() => {
    if (autoFiredRef.current) return;
    if (hasData) {
      autoFiredRef.current = true;
      return;
    }
    if (
      commandStatus === 'sending' ||
      commandStatus === 'sent' ||
      commandStatus === 'delivered' ||
      commandStatus === 'queued'
    ) {
      autoFiredRef.current = true;
      return;
    }
    autoFiredRef.current = true;
    if (!skipOnMount) {
      fetchFn();
    }
  }, [hasData, commandStatus, fetchFn, skipOnMount]);
}
