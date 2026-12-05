import { useEffect, useRef, useState, useCallback } from 'react';

type Listener<T> = (clientId: string, payload: T, binary?: ArrayBuffer) => void;
type Subscriber<T> = (listener: Listener<T>) => () => void;

interface UseDeviceStreamOptions<TPayload, TState> {
  clientId: string;
  subscribe: Subscriber<TPayload>;
  initialValue: TState;
  reducer: (state: TState, payload: TPayload, binary?: ArrayBuffer) => TState;
  filter?: (payload: TPayload) => boolean;
}

export interface UseDeviceStream<TState> {
  state: TState;
  reset: (next?: TState) => void;
}

export function useDeviceStream<TPayload, TState>({
  clientId,
  subscribe,
  initialValue,
  reducer,
  filter,
}: UseDeviceStreamOptions<TPayload, TState>): UseDeviceStream<TState> {
  const [state, setState] = useState<TState>(initialValue);
  const reducerRef = useRef(reducer);
  reducerRef.current = reducer;
  const filterRef = useRef(filter);
  filterRef.current = filter;

  useEffect(() => {
    const unsub = subscribe((cid: string, payload: TPayload, binary?: ArrayBuffer) => {
      if (cid !== clientId) return;
      if (filterRef.current && !filterRef.current(payload)) return;
      setState((prev) => reducerRef.current(prev, payload, binary));
    });
    return unsub;
  }, [clientId, subscribe]);

  const reset = useCallback(
    (next?: TState) => {
      setState(next ?? initialValue);
    },
    [initialValue],
  );

  return { state, reset };
}
