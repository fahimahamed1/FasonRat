import { useState, useEffect, useRef } from 'react';
import { fetchAuthBlob } from '@/lib/api-client';

const MAX_CACHED_ENTRIES = 40;
const mediaCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

function getCached(url: string): string | null {
  const objUrl = mediaCache.get(url);
  if (objUrl) {
    mediaCache.delete(url);
    mediaCache.set(url, objUrl);
    return objUrl;
  }
  return null;
}

function putCached(url: string, objUrl: string): void {
  if (mediaCache.has(url)) mediaCache.delete(url);
  mediaCache.set(url, objUrl);

  while (mediaCache.size > MAX_CACHED_ENTRIES) {
    const oldest = mediaCache.keys().next().value;
    if (oldest === undefined) break;
    const oldUrl = mediaCache.get(oldest);
    mediaCache.delete(oldest);
    if (oldUrl) {
      try {
        URL.revokeObjectURL(oldUrl);
      } catch {}
    }
  }
}

export function clearMediaCache(): void {
  for (const objUrl of mediaCache.values()) {
    try {
      URL.revokeObjectURL(objUrl);
    } catch {}
  }
  mediaCache.clear();
  inflightRequests.clear();
}

export function useAuthMedia(url: string | null): {
  url: string | null;
  loading: boolean;
  error: boolean;
} {
  const [objectUrl, setObjectUrl] = useState<string | null>(() => (url ? getCached(url) : null));
  const [loading, setLoading] = useState(() => (url ? !getCached(url) : false));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url) {
      setObjectUrl(null);
      setLoading(false);
      setError(false);
      return;
    }

    const cached = getCached(url);
    if (cached) {
      setObjectUrl(cached);
      setLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);

    let promise = inflightRequests.get(url);
    if (!promise) {
      promise = fetchAuthBlob(url)
        .then((blob) => {
          if (!blob) return null;
          const objUrl = URL.createObjectURL(blob);
          putCached(url, objUrl);
          return objUrl;
        })
        .finally(() => {
          inflightRequests.delete(url);
        });
      inflightRequests.set(url, promise);
    }

    promise.then((objUrl) => {
      if (cancelled) return;
      if (!objUrl) {
        setObjectUrl(null);
        setLoading(false);
        setError(true);
        return;
      }
      setObjectUrl(objUrl);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [url]);

  return { url: objectUrl, loading, error };
}

export function useAuthVideoMeta(
  url: string | null,
  sourceUrl?: string | null,
): {
  durationSec: number | null;
  posterUrl: string | null;
  ready: boolean;
} {
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const posterRef = useRef<string | null>(null);
  const sharedUrl = sourceUrl ?? url;

  useEffect(() => {
    setReady(false);
    setDurationSec(null);
    if (!sharedUrl) {
      setPosterUrl(null);
      return;
    }

    if (posterRef.current) {
      try {
        URL.revokeObjectURL(posterRef.current);
      } catch {}
      posterRef.current = null;
    }

    if (sourceUrl) {
      setPosterUrl(sourceUrl);
      setReady(false);
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.src = sourceUrl;
      probe.onloadedmetadata = () => {
        const d = probe.duration;
        setDurationSec(Number.isFinite(d) && d > 0 ? Math.round(d) : null);
        setReady(true);
      };
      probe.onerror = () => setReady(true);

      return () => {
        probe.onloadedmetadata = null;
        probe.onerror = null;
        try {
          probe.pause?.();
          probe.removeAttribute('src');
          probe.load();
        } catch {}
      };
    }

    let cancelled = false;
    let probe: HTMLVideoElement | null = null;
    fetchAuthBlob(url!).then((blob) => {
      if (cancelled || !blob) return;
      const objUrl = URL.createObjectURL(blob);
      if (posterRef.current) URL.revokeObjectURL(posterRef.current);
      posterRef.current = objUrl;
      setPosterUrl(objUrl);
      probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.src = objUrl;
      probe.onloadedmetadata = () => {
        if (cancelled) return;
        const d = probe!.duration;
        setDurationSec(Number.isFinite(d) && d > 0 ? Math.round(d) : null);
        setReady(true);
      };
      probe.onerror = () => {
        if (cancelled) return;
        setReady(true);
      };
    });
    return () => {
      cancelled = true;

      if (probe) {
        probe.onloadedmetadata = null;
        probe.onerror = null;
        try {
          probe.pause?.();
          probe.removeAttribute('src');
          probe.load();
        } catch {}
      }
    };
  }, [url, sourceUrl, sharedUrl]);

  useEffect(() => {
    return () => {
      if (posterRef.current) {
        URL.revokeObjectURL(posterRef.current);
        posterRef.current = null;
      }
    };
  }, []);

  return { durationSec, posterUrl, ready };
}
