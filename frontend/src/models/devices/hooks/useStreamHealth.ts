import { useCallback, useEffect, useRef, useState } from 'react';
import type { StreamHealth } from '@/shared/types';

interface StreamHealthState extends StreamHealth {
  reset: () => void;
  registerFrame: (bytes: number) => void;
}

const STALE_MS = 3000;

export function useStreamHealth(active: boolean): StreamHealthState {
  const [health, setHealth] = useState<StreamHealth>({
    fps: 0,
    bandwidthKBps: 0,
    lastFrameAgoMs: 0,
    totalFrames: 0,
    quality: 'stale',
  });
  const frameCountRef = useRef(0);
  const bytesRef = useRef(0);
  const lastFrameAtRef = useRef(0);
  const totalFramesRef = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!active) {
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
      setHealth({
        fps: 0,
        bandwidthKBps: 0,
        lastFrameAgoMs: lastFrameAtRef.current ? Date.now() - lastFrameAtRef.current : 0,
        totalFrames: totalFramesRef.current,
        quality: 'stale',
      });
      frameCountRef.current = 0;
      bytesRef.current = 0;
      return;
    }
    tickRef.current = setInterval(() => {
      const now = Date.now();
      const fps = frameCountRef.current;
      const bytes = bytesRef.current;
      const last = lastFrameAtRef.current;
      const lastAgo = last ? now - last : 0;
      let quality: StreamHealth['quality'] = 'stale';
      if (last && lastAgo < STALE_MS) {
        if (fps >= 8) quality = 'good';
        else if (fps >= 3) quality = 'fair';
        else quality = 'poor';
      }
      setHealth({
        fps,
        bandwidthKBps: Math.round(bytes / 1024),
        lastFrameAgoMs: lastAgo,
        totalFrames: totalFramesRef.current,
        quality,
      });
      frameCountRef.current = 0;
      bytesRef.current = 0;
    }, 1000);
    return () => {
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
    };
  }, [active]);

  const reset = useCallback(() => {
    frameCountRef.current = 0;
    bytesRef.current = 0;
    lastFrameAtRef.current = 0;
    totalFramesRef.current = 0;
    setHealth({
      fps: 0,
      bandwidthKBps: 0,
      lastFrameAgoMs: 0,
      totalFrames: 0,
      quality: 'stale',
    });
  }, []);

  const registerFrame = useCallback((bytes: number) => {
    frameCountRef.current++;
    bytesRef.current += bytes;
    lastFrameAtRef.current = Date.now();
    totalFramesRef.current++;
  }, []);

  return { ...health, reset, registerFrame };
}
