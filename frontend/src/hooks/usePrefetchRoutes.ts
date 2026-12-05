import { useEffect, useRef } from 'react';

type ImportFactory = () => Promise<unknown>;

export function usePrefetchRoutes(factories: ImportFactory[], enabled = true) {
  const factoriesRef = useRef(factories);
  factoriesRef.current = factories;

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const run = () => {
      if (cancelled) return;

      Promise.allSettled(factoriesRef.current.map((f) => f())).catch(() => {});
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const handle = (
        window as Window & {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          cancelIdleCallback?: (handle: number) => void;
        }
      ).requestIdleCallback;
      const cancel = (
        window as Window & {
          cancelIdleCallback?: (handle: number) => void;
        }
      ).cancelIdleCallback;
      if (handle && cancel) {
        const id = handle(run, { timeout: 3000 });
        return () => {
          cancelled = true;
          cancel(id);
        };
      }
    }

    const id = window.setTimeout(run, 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [enabled]);
}
