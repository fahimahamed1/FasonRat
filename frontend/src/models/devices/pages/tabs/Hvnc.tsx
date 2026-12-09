import { useRef, useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceCommand } from '@/models/devices/hooks';
import { onBinaryEvent, onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext } from '@/shared/types';
import {
  DevicePageHeader,
  ErrorAlert,
  LoadingSkeleton,
  EmptyState,
  SectionCard,
} from '@/models/devices/components/shared';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast-store';
import { cn } from '@/shared/utils';
import JMuxer from 'jmuxer';
import {
  Monitor,
  Play,
  Square,
  Settings2,
  MousePointerClick,
  Maximize2,
  Minimize2,
  Camera,
  Loader2,
  Keyboard,
  Send,
} from 'lucide-react';

interface HvncPayload {
  action: string;
  width?: number;
  height?: number;
  streaming?: boolean;
  started?: boolean;
  completed?: boolean;
  error?: string;
  needsPermission?: boolean;
  transferId?: number;
  status?: string;
  preset?: string;
  accessibilityEnabled?: boolean;
  accessibilityConnected?: boolean;
  projectionReady?: boolean;
  codec?: string;
  keyframe?: boolean;
  timestamp?: number;
  originalAction?: string;
  restarted?: boolean;
  generation?: number;
}

type Preset = 'low' | 'standard' | 'high';

type VideoFrameCallbackCapable = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, metadata: unknown) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

const PRESET_INFO: Record<Preset, { label: string; desc: string; bandwidth: string; network: string; fps: number }> = {
  low: {
    label: 'Low',
    desc: 'Less data, poor networks',
    bandwidth: '~1.0 Mbps',
    network: 'Good for 3G',
    fps: 15,
  },
  standard: {
    label: 'Standard',
    desc: 'Balanced for most network',
    bandwidth: '~2.7 Mbps',
    network: 'Good for 4G',
    fps: 20,
  },
  high: { label: 'High', desc: 'Best quality, high network', bandwidth: '~12 Mbps', network: 'Needs WiFi/5G', fps: 30 },
};

const START_CODE = new Uint8Array([0, 0, 0, 1]);

const WIRE_FLAG_KEYFRAME = 0x08;

interface PendingFrame {
  data: Uint8Array;
  isKey: boolean;
}

function avccToAnnexB(data: Uint8Array): Uint8Array | null {
  let totalSize = 0;
  const nals: Uint8Array[] = [];
  let offset = 0;
  while (offset + 5 <= data.length) {
    const nalLen = (data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3];
    if (nalLen <= 0 || offset + 4 + nalLen > data.length) break;
    const nal = data.subarray(offset + 4, offset + 4 + nalLen);
    nals.push(nal);
    totalSize += 4 + nal.length;
    offset += 4 + nalLen;
  }
  if (nals.length === 0) return null;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const nal of nals) {
    out.set(START_CODE, pos);
    pos += 4;
    out.set(nal, pos);
    pos += nal.length;
  }
  return out;
}

const NAV_KEYS = new Set(['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export default function HvncPage() {
  const { clientId: id, online } = useOutletContext<DeviceOutletContext>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState<'idle' | 'starting' | 'granting_permission' | 'streaming' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState<Preset>(() => (localStorage.getItem('hvnc-preset') as Preset) || 'standard');
  const [autoAccept, setAutoAccept] = useState(() => localStorage.getItem('hvnc-autoAccept') !== 'false');
  const [showSettings, setShowSettings] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [codecInfo, setCodecInfo] = useState('H.264');
  const [streamDims, setStreamDims] = useState<{ w: number; h: number } | null>(null);
  const [inputEnabled, setInputEnabled] = useState(true);
  const [showTextInput, setShowTextInput] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [frameCounter, setFrameCounter] = useState(0);
  const [actualFps, setActualFps] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [inputAck, setInputAck] = useState<{ completed: boolean; visible: boolean } | null>(null);
  const [mseReady, setMseReady] = useState(false);

  const frameCounterRef = useRef(0);
  const fpsCountRef = useRef(0);
  const fpsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamingRef = useRef(false);
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startingRef = useRef(false);
  const inputEnabledRef = useRef(true);
  const lastKeyReqRef = useRef(0);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jmuxerRef = useRef<JMuxer | null>(null);
  const streamDimsRef = useRef<{ w: number; h: number } | null>(null);
  const skipUntilKeyRef = useRef(true);
  const mseReadyRef = useRef(false);
  const fpsRef = useRef(20);
  const hvncTransferIdRef = useRef(0);
  const lastFrameTimeRef = useRef(0);
  const [stalled, setStalled] = useState(false);
  const stalledRef = useRef(false);
  const stallStrikesRef = useRef(0);

  const pendingFramesRef = useRef<PendingFrame[]>([]);

  const lastReinitRef = useRef(0);

  const currentGenerationRef = useRef(0);

  const restartingRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('hvnc-preset', preset);
  }, [preset]);
  useEffect(() => {
    localStorage.setItem('hvnc-autoAccept', String(autoAccept));
  }, [autoAccept]);
  useEffect(() => {
    fpsRef.current = PRESET_INFO[preset].fps;
  }, [preset]);

  useEffect(() => {
    mseReadyRef.current = mseReady;
  }, [mseReady]);

  const { send, commandStatus, commandSummary } = useDeviceCommand(id);

  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);
  useEffect(() => {
    inputEnabledRef.current = inputEnabled;
  }, [inputEnabled]);
  useEffect(() => {
    streamDimsRef.current = streamDims;
  }, [streamDims]);

  useEffect(() => {
    if (!inputAck?.visible) return;
    const t = setTimeout(() => setInputAck((prev) => (prev ? { ...prev, visible: false } : null)), 1500);
    return () => clearTimeout(t);
  }, [inputAck]);

  const selectPreset = useCallback(
    (p: Preset) => {
      setPreset(p);
      if (streamingRef.current) {
        send('hvnc', 'restart', { preset: p, autoAccept }).catch(() => {});
      }
    },
    [send, autoAccept],
  );

  const teardownJmuxer = useCallback(() => {
    if (jmuxerRef.current) {
      try {
        jmuxerRef.current.destroy();
      } catch {}
      jmuxerRef.current = null;
    }
    skipUntilKeyRef.current = true;
    mseReadyRef.current = false;
    setMseReady(false);
    pendingFramesRef.current = [];
  }, []);

  const resetToDefaults = useCallback(() => {
    setPreset('standard');
    setAutoAccept(true);
  }, []);

  const requestKeyframe = useCallback(() => {
    if (restartingRef.current) return;
    const now = Date.now();
    if (now - lastKeyReqRef.current < 800) return;
    lastKeyReqRef.current = now;
    send('hvnc', 'request_keyframe').catch(() => {});
  }, [send]);

  const initJmuxer = useCallback(() => {
    if (jmuxerRef.current) return;
    const v = videoRef.current;
    if (!v) return;
    if (!JMuxer.isSupported('video/mp4; codecs="avc1.42e01e"')) {
      setError('H.264 MSE not supported in this browser');
      return;
    }
    skipUntilKeyRef.current = true;
    jmuxerRef.current = new JMuxer({
      node: v,
      mode: 'video',
      flushingTime: 0,
      clearBuffer: true,
      fps: fpsRef.current,
      onReady: () => {
        mseReadyRef.current = true;
        setMseReady(true);
        const v = videoRef.current;
        if (v && v.paused) v.play().catch(() => {});

        const jm = jmuxerRef.current;
        const pending = pendingFramesRef.current;
        pendingFramesRef.current = [];
        let sawKey = false;
        if (jm && pending.length > 0) {
          for (const frame of pending) {
            if (frame.isKey) sawKey = true;
            if (!sawKey) continue;
            const ab = avccToAnnexB(frame.data);
            if (!ab) continue;
            try {
              jm.feed({ video: ab, isKeyFrame: frame.isKey });
            } catch {}
          }
        }
        skipUntilKeyRef.current = !sawKey;
        if (!sawKey) requestKeyframe();
      },
      onError: (err: unknown) => {
        setError(`MSE error: ${err}`);
        skipUntilKeyRef.current = true;
        requestKeyframe();
      },
    });
  }, [requestKeyframe]);

  const reinitJmuxer = useCallback(() => {
    const now = Date.now();
    if (now - lastReinitRef.current < 500) return;
    lastReinitRef.current = now;
    restartingRef.current = true;
    teardownJmuxer();
    skipUntilKeyRef.current = true;
    initJmuxer();

    setTimeout(() => {
      restartingRef.current = false;
    }, 3000);
  }, [teardownJmuxer, initJmuxer]);

  useEffect(() => {
    return () => {
      if (streamingRef.current && id) send('hvnc', 'stop').catch(() => {});
      teardownJmuxer();
      if (fpsTimerRef.current) clearInterval(fpsTimerRef.current);
      if (startTimeoutRef.current) clearTimeout(startTimeoutRef.current);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [id, send, teardownJmuxer]);

  useEffect(() => {
    setStreaming(false);
    streamingRef.current = false;
    startingRef.current = false;
    setStatus('idle');
    setError(null);
    setStreamDims(null);
    setCodecInfo('H.264');
    setFrameCounter(0);
    frameCounterRef.current = 0;
    setActualFps(0);
    fpsCountRef.current = 0;
    stalledRef.current = false;
    setStalled(false);
    lastFrameTimeRef.current = 0;
    hvncTransferIdRef.current = 0;
    setMseReady(false);
    mseReadyRef.current = false;
    skipUntilKeyRef.current = true;
    setInputAck(null);
    pendingFramesRef.current = [];
    lastReinitRef.current = 0;
    currentGenerationRef.current = 0;
    restartingRef.current = false;
  }, [id, teardownJmuxer]);

  useEffect(() => {
    if (id) {
      setLoading(false);
      send('hvnc', 'status').catch(() => {});
    }
  }, [id, send]);

  useEffect(() => {
    const unsub = onTypedEvent('client:hvnc', (cid: string, payload: HvncPayload) => {
      if (cid !== id) return;
      const action = String(payload.action ?? '');
      const payloadTid = Number(payload.transferId);
      if (
        Number.isFinite(payloadTid) &&
        payloadTid > 0 &&
        action === 'stream_info' &&
        hvncTransferIdRef.current > 0 &&
        payloadTid !== hvncTransferIdRef.current
      ) {
        return;
      }
      if (
        Number.isFinite(payloadTid) &&
        payloadTid > 0 &&
        (action === 'start' || action === 'restart' || action === 'status' || action === 'stream_info')
      ) {
        hvncTransferIdRef.current = payloadTid;
      }
      if (action === 'start') {
        if (payload.needsPermission) setStatus('granting_permission');
        if (payload.started === true) {
          startingRef.current = false;
          setStreaming(true);
          streamingRef.current = true;
          setStatus('streaming');
          if (startTimeoutRef.current) {
            clearTimeout(startTimeoutRef.current);
            startTimeoutRef.current = null;
          }
        }
      } else if (action === 'stop') {
        setStreaming(false);
        streamingRef.current = false;
        setStatus('idle');
        if (startTimeoutRef.current) {
          clearTimeout(startTimeoutRef.current);
          startTimeoutRef.current = null;
        }
        startingRef.current = false;
        teardownJmuxer();
        if (payload.error) {
          toast.error('HVNC stopped', payload.error);
        }
      } else if (action === 'restart') {
        if (payload.streaming === true) {
          reinitJmuxer();
        } else {
          setStreaming(false);
          streamingRef.current = false;
          setStatus('idle');
          teardownJmuxer();
        }
      } else if (action === 'status') {
        setStatus(payload.streaming === true ? 'streaming' : 'idle');
        setStreaming(payload.streaming === true);
        if (payload.streaming === true) {
          startingRef.current = false;
          if (startTimeoutRef.current) {
            clearTimeout(startTimeoutRef.current);
            startTimeoutRef.current = null;
          }
          streamingRef.current = true;

          const gen = Number(payload.generation ?? 0);
          if (gen > 0) currentGenerationRef.current = gen;
          if (payload.restarted === true) {
            reinitJmuxer();
          }
        } else {
          streamingRef.current = false;
          teardownJmuxer();
        }
        if (payload.width && payload.height) {
          setStreamDims({ w: payload.width, h: payload.height });
          setCodecInfo(`H.264 ${payload.width}x${payload.height}`);
        }
        if (payload.preset) {
          setPreset(payload.preset as Preset);
        }
      } else if (action === 'stream_info') {
        if (payload.width && payload.height) {
          setStreamDims({ w: payload.width, h: payload.height });
          setCodecInfo(`H.264 ${payload.width}x${payload.height}`);

          if (payload.keyframe === true && streamingRef.current) {
            reinitJmuxer();
          }
        }
      } else if (action === 'input_ack') {
        setInputAck({ completed: payload.completed === true, visible: true });
      } else if (action === 'error' || payload.error) {
        const ctx = payload.originalAction ? ` (${payload.originalAction})` : '';
        toast.error('HVNC error', `${payload.error ?? 'HVNC error'}${ctx}`);
        setError(String(payload.error ?? 'HVNC error'));
        setStatus('error');
        if (startingRef.current) startingRef.current = false;
        setStreaming(false);
        streamingRef.current = false;
        teardownJmuxer();
      }
    });
    return unsub;
  }, [id, teardownJmuxer, initJmuxer, reinitJmuxer]);

  useEffect(() => {
    const unsub = onTypedEvent('client:disconnect', (cid: string) => {
      if (cid !== id) return;
      setStreaming(false);
      streamingRef.current = false;
      setStatus('idle');
      setError('Device disconnected');
      startingRef.current = false;
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
        startTimeoutRef.current = null;
      }
      teardownJmuxer();
    });
    return unsub;
  }, [id, teardownJmuxer]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== id) return;
        send('hvnc', 'status').catch(() => {});
      },
      id,
    );
    return unsub;
  }, [id, send]);

  useEffect(() => {
    if (!streaming) {
      if (fpsTimerRef.current) {
        clearInterval(fpsTimerRef.current);
        fpsTimerRef.current = null;
      }
      return;
    }

    const v = videoRef.current;
    if (!v || typeof (v as VideoFrameCallbackCapable).requestVideoFrameCallback !== 'function') {
      let lastFrames = frameCounterRef.current;
      fpsTimerRef.current = setInterval(() => {
        const delta = frameCounterRef.current - lastFrames;
        lastFrames = frameCounterRef.current;
        setActualFps(delta);
        setFrameCounter(frameCounterRef.current);
      }, 1000);
      return () => {
        if (fpsTimerRef.current) clearInterval(fpsTimerRef.current);
      };
    }
    let lastTime = performance.now();
    let rafId: number;
    const onFrame = (_now: number) => {
      fpsCountRef.current++;
      rafId = (v as VideoFrameCallbackCapable).requestVideoFrameCallback(onFrame);
    };
    rafId = (v as VideoFrameCallbackCapable).requestVideoFrameCallback(onFrame);

    const intervalId: ReturnType<typeof setInterval> = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - lastTime) / 1000;
      const fps = Math.round(fpsCountRef.current / elapsed);
      setActualFps(fps);
      setFrameCounter(frameCounterRef.current);
      fpsCountRef.current = 0;
      lastTime = now;
    }, 500);
    return () => {
      if (rafId) (v as VideoFrameCallbackCapable).cancelVideoFrameCallback(rafId);
      clearInterval(intervalId);
    };
  }, [streaming]);

  useEffect(() => {
    if (streaming && !jmuxerRef.current) {
      initJmuxer();
    }
  }, [streaming, initJmuxer]);

  useEffect(() => {
    if (!streaming) return;
    const unsub = onBinaryEvent('client:hvnc', (cid, meta, binary) => {
      if (cid !== id) return;
      const metaTid = Number(meta.transferId);
      const wantTid = hvncTransferIdRef.current;
      if (wantTid > 0 && Number.isFinite(metaTid) && metaTid > 0 && metaTid !== wantTid) return;
      const data = new Uint8Array(binary);
      if (data.length === 0) return;

      const wireFlags = Number(meta.flags ?? 0);
      const isKey = (wireFlags & WIRE_FLAG_KEYFRAME) !== 0;

      const frameGen = Number(meta.generation ?? 0);
      if (frameGen > 0 && currentGenerationRef.current > 0 && frameGen !== currentGenerationRef.current) {
        currentGenerationRef.current = frameGen;
        reinitJmuxer();
      } else if (frameGen > 0) {
        currentGenerationRef.current = frameGen;
      }

      const jm = jmuxerRef.current;

      if (!jm || !mseReadyRef.current) {
        if (isKey) {
          pendingFramesRef.current = [{ data, isKey }];
        } else if (pendingFramesRef.current.length > 0 && pendingFramesRef.current.length < 3) {
          pendingFramesRef.current.push({ data, isKey });
        }
        return;
      }

      if (skipUntilKeyRef.current) {
        if (!isKey) return;
        skipUntilKeyRef.current = false;
      }
      const annexB = avccToAnnexB(data);
      if (!annexB) return;
      jm.feed({ video: annexB, isKeyFrame: isKey });
      frameCounterRef.current++;
      lastFrameTimeRef.current = Date.now();
      const v = videoRef.current;
      if (v && !v.seeking && v.buffered.length > 0) {
        const end = v.buffered.end(v.buffered.length - 1);
        if (end - v.currentTime > 0.45) {
          try {
            v.currentTime = Math.max(0, end - 0.12);
          } catch {}
        }
      }
      if (stalledRef.current) {
        stalledRef.current = false;
        setStalled(false);
        stallStrikesRef.current = 0;
      }
    });
    return unsub;
  }, [streaming, id, reinitJmuxer]);

  useEffect(() => {
    if (!streaming) {
      lastFrameTimeRef.current = 0;
      stalledRef.current = false;
      setStalled(false);
      return;
    }
    lastFrameTimeRef.current = Date.now();
    const timer = setInterval(() => {
      if (!streamingRef.current) return;
      const last = lastFrameTimeRef.current;
      if (last > 0 && Date.now() - last > 2000) {
        stalledRef.current = true;
        setStalled(true);
        requestKeyframe();
        stallStrikesRef.current++;
        if (stallStrikesRef.current >= 6) {
          stallStrikesRef.current = 0;
          lastFrameTimeRef.current = Date.now();
          reinitJmuxer();
        }
      } else {
        stallStrikesRef.current = 0;
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [streaming, requestKeyframe, reinitJmuxer]);

  const startStream = useCallback(async () => {
    if (!id || startingRef.current) return;
    setError(null);
    setStatus('starting');
    startingRef.current = true;
    teardownJmuxer();
    startTimeoutRef.current = setTimeout(() => {
      if (startingRef.current) {
        startingRef.current = false;
        setStatus('idle');
        setError('Start timed out - device may be offline or permission denied');
      }
    }, 30000);
    try {
      await send('hvnc', 'start', { preset, autoAccept });
    } catch {
      setError('Failed to send start command');
      startingRef.current = false;
      setStatus('idle');
    }
  }, [id, send, preset, autoAccept, teardownJmuxer]);

  const stopStream = useCallback(async () => {
    if (!id) return;
    try {
      await send('hvnc', 'stop');
    } catch {}
    setStreaming(false);
    streamingRef.current = false;
    setStatus('idle');
    if (startTimeoutRef.current) {
      clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
    teardownJmuxer();
    startingRef.current = false;
  }, [id, send, teardownJmuxer]);

  const checkStatus = useCallback(async () => {
    if (!id) return;
    try {
      await send('hvnc', 'status');
    } catch {}
  }, [id, send]);

  const sendInput = useCallback(
    (inputType: string, data: Record<string, unknown>) => {
      if (!id || !streaming || !inputEnabled) return;
      send('hvnc', 'input', { inputType, ...data }).catch(() => {});
    },
    [id, send, streaming, inputEnabled],
  );

  const submitText = useCallback(() => {
    const text = textInput.trim();
    if (!text) return;
    sendInput('text', { text });
    setTextInput('');
  }, [textInput, sendInput]);

  useEffect(() => {
    if (!streaming || !inputEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (!NAV_KEYS.has(e.key)) return;
      e.preventDefault();
      sendInput('key', { key: e.key });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [streaming, inputEnabled, sendInput]);

  const screenshot = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    const link = document.createElement('a');
    link.download = `hvnc_${id}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }, [id]);

  const toggleFullscreen = useCallback(() => {
    setFullscreen((f) => {
      if (!f) {
        if (containerRef.current?.requestFullscreen) containerRef.current.requestFullscreen().catch(() => {});
      } else {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      }
      return !f;
    });
  }, []);

  useEffect(() => {
    const onFsChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const scheduleControlsHide = useCallback(() => {
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (streamingRef.current && inputEnabledRef.current) setShowControls(false);
    }, 3000);
  }, []);

  const getCoords = useCallback(
    (e: React.MouseEvent | React.TouchEvent | WheelEvent): { x: number; y: number } | null => {
      const el = videoRef.current;
      if (!el || el.offsetWidth === 0) return null;
      const dims = streamDimsRef.current ?? (el.videoWidth ? { w: el.videoWidth, h: el.videoHeight } : null);
      if (!dims) return null;
      const rect = el.getBoundingClientRect();
      let clientX: number, clientY: number;
      if ('touches' in e) {
        const t = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0];
        if (!t) return null;
        clientX = t.clientX;
        clientY = t.clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      const elemW = rect.width;
      const elemH = rect.height;
      const videoRatio = dims.w / dims.h;
      const elemRatio = elemW / elemH;
      let contentW: number, contentH: number, offsetX: number, offsetY: number;
      if (videoRatio > elemRatio) {
        contentW = elemW;
        contentH = elemW / videoRatio;
        offsetX = 0;
        offsetY = (elemH - contentH) / 2;
      } else {
        contentH = elemH;
        contentW = elemH * videoRatio;
        offsetX = (elemW - contentW) / 2;
        offsetY = 0;
      }
      const relX = clientX - rect.left - offsetX;
      const relY = clientY - rect.top - offsetY;
      if (relX < 0 || relY < 0 || relX > contentW || relY > contentH) return null;
      const x = (relX / contentW) * dims.w;
      const y = (relY / contentH) * dims.h;
      return { x: Math.round(x), y: Math.round(y) };
    },
    [],
  );

  const handlePointerDown = useCallback(
    (e: React.MouseEvent) => {
      if (!inputEnabled) return;
      const coords = getCoords(e);
      if (coords) swipeStartRef.current = { ...coords, time: Date.now() };
      setShowControls(true);
      scheduleControlsHide();
    },
    [getCoords, inputEnabled, scheduleControlsHide],
  );

  const finishGesture = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      if (!inputEnabled || !swipeStartRef.current) return;
      const coords = getCoords(e);
      if (!coords) {
        swipeStartRef.current = null;
        return;
      }
      const start = swipeStartRef.current;
      swipeStartRef.current = null;
      const dx = coords.x - start.x;
      const dy = coords.y - start.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const duration = Date.now() - start.time;
      if (dist < 10 && duration < 500) {
        sendInput('tap', { x: start.x, y: start.y });
      } else if (duration >= 500 && dist < 10) {
        sendInput('longpress', { x: start.x, y: start.y, duration: Math.min(duration, 5000) });
      } else {
        sendInput('swipe', { x: start.x, y: start.y, dx, dy, duration });
      }
    },
    [getCoords, sendInput, inputEnabled],
  );

  const handlePointerUp = useCallback((e: React.MouseEvent) => finishGesture(e), [finishGesture]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      if (!inputEnabled) return;
      const coords = getCoords(e);
      if (coords) swipeStartRef.current = { ...coords, time: Date.now() };
      setShowControls(true);
      scheduleControlsHide();
    },
    [getCoords, inputEnabled, scheduleControlsHide],
  );

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    e.preventDefault();
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      e.preventDefault();
      finishGesture(e);
    },
    [finishGesture],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (!inputEnabled) return;
      e.preventDefault();
      const coords = getCoords(e);
      if (coords) sendInput('longpress', { x: coords.x, y: coords.y, duration: 1000 });
    },
    [inputEnabled, getCoords, sendInput],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!inputEnabled) return;
      const coords = getCoords(e);
      if (!coords) return;
      const dy = Math.round(e.deltaY * 0.5);
      if (Math.abs(dy) < 5) return;
      sendInput('swipe', { x: coords.x, y: coords.y, dx: 0, dy, duration: 200 });
    },
    [inputEnabled, getCoords, sendInput],
  );

  if (loading) return <LoadingSkeleton rows={2} />;

  const busy = commandStatus === 'sending' || startingRef.current;

  return (
    <div className="space-y-4">
      <DevicePageHeader
        title="HVNC Screen Mirror"
        subtitle={
          streaming
            ? `${codecInfo} · ${actualFps} fps · ${frameCounter} frames${mseReady ? ' · Live' : ' · Connecting'}`
            : 'Remote screen capture & input'
        }
        badge={streaming ? { label: 'Live', variant: 'live', dot: true } : undefined}
        actions={[
          { label: 'Status', onClick: checkStatus, disabled: !online, variant: 'outline' },
          { label: 'Quality', icon: Settings2, onClick: () => setShowSettings((s) => !s), variant: 'outline' },
          streaming
            ? { label: 'Stop', icon: Square, onClick: stopStream, variant: 'destructive' }
            : { label: 'Start', icon: Play, onClick: startStream, disabled: !online },
        ]}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {showSettings && (
        <SectionCard
          title="Stream Quality"
          icon={Settings2}
          actions={
            <Button size="sm" variant="ghost" onClick={resetToDefaults} data-tooltip="Reset to defaults">
              <Settings2 className="h-3.5 w-3.5" />
            </Button>
          }
        >
          <div className="grid grid-cols-3 gap-2 mb-4">
            {(['low', 'standard', 'high'] as const).map((p) => {
              const info = PRESET_INFO[p];
              const active = preset === p;
              return (
                <button
                  key={p}
                  onClick={() => selectPreset(p)}
                  disabled={!online}
                  className={cn(
                    'flex flex-col items-center gap-1 p-3 rounded-lg border text-center transition-all duration-150 ease-out active:scale-[0.98]',
                    active
                      ? 'border-primary bg-primary/10 text-primary shadow-elevation-1'
                      : 'border-hairline bg-inset hover:bg-inset/50 hover:border-primary/30 text-muted-foreground',
                    !online && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  <span className="text-sm font-medium">{info.label}</span>
                  <span className="text-[10px] leading-tight">{info.desc}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-inset border border-hairline">
            <span className="text-[11px] text-muted-foreground">Estimated bandwidth</span>
            <span className="text-[11px] font-mono font-medium tabular-nums">{PRESET_INFO[preset].bandwidth}</span>
          </div>
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-inset border border-hairline mt-2">
            <span className="text-[11px] text-muted-foreground">Network fit</span>
            <span className="text-[11px] font-medium">{PRESET_INFO[preset].network}</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 p-3 rounded-md bg-inset border border-hairline">
            <span className="text-xs font-medium">Auto accept screen capture</span>
            <Switch checked={autoAccept} onCheckedChange={setAutoAccept} />
          </div>
          <p className="text-[11px] text-muted-foreground mt-3">H.264 streaming with touch controls</p>
        </SectionCard>
      )}

      {error && (
        <ErrorAlert
          message={error}
          onRetry={() => {
            setError(null);
            setStatus('idle');
            checkStatus();
          }}
        />
      )}

      {(status === 'starting' || status === 'granting_permission') && !streaming && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 animate-in">
            <div className="relative h-16 w-16" aria-hidden="true">
              <div className="absolute inset-0 rounded-full bg-primary/20 blur-xl animate-pulse-soft" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-primary/30 bg-primary/10">
                {status === 'granting_permission' ? (
                  <Loader2 className="h-8 w-8 text-primary animate-pulse-live" />
                ) : (
                  <Loader2 className="h-8 w-8 text-primary animate-spin" />
                )}
              </div>
            </div>
            <div className="text-center">
              <p className="text-sm font-medium">
                {status === 'granting_permission' ? 'Granting Permission' : 'Starting Stream'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {status === 'granting_permission'
                  ? 'Auto-accepting screen capture consent on device...'
                  : 'Initializing H.264 encoder and virtual display...'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {streaming ? (
        <Card className="overflow-hidden p-0">
          <div
            ref={containerRef}
            className={cn(
              'relative isolate bg-black rounded-lg overflow-hidden',
              fullscreen && 'h-screen rounded-none',
            )}
          >
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              disablePictureInPicture
              disableRemotePlayback
              preload="auto"
              controls={false}
              className="w-full bg-black block"
              style={{
                maxHeight: fullscreen ? '100vh' : '65vh',
                cursor: inputEnabled ? 'pointer' : 'default',
                touchAction: 'none',
                objectFit: 'contain',
              }}
              onMouseDown={handlePointerDown}
              onMouseUp={handlePointerUp}
              onMouseMove={() => {
                setShowControls(true);
                scheduleControlsHide();
              }}
              onContextMenu={handleContextMenu}
              onWheel={handleWheel}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            />

            {streaming && !mseReady && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-black/70 backdrop-blur-sm border border-white/10">
                  <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                  <span className="text-[11px] text-white/80">Waiting for video...</span>
                </div>
              </div>
            )}

            {streaming && mseReady && stalled && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-warning/90 backdrop-blur-sm border border-warning/30">
                  <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                  <span className="text-[11px] text-white font-medium">Stream stalled, requesting keyframe...</span>
                </div>
              </div>
            )}

            <div
              className={cn(
                'absolute top-0 left-0 right-0 p-3 flex items-center justify-between transition-opacity duration-300',
                showControls ? 'opacity-100' : 'opacity-0 pointer-events-none',
              )}
            >
              <div className="flex items-center gap-2">
                <Badge variant="live" dot>
                  LIVE
                </Badge>
                {streamDims && (
                  <div className="px-2.5 py-1 rounded-md bg-black/70 backdrop-blur-sm border border-white/10 text-[11px] text-white/80 font-mono">
                    {streamDims.w}x{streamDims.h}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="px-2.5 py-1 rounded-md bg-black/70 backdrop-blur-sm border border-white/10 text-[11px] text-white/80 font-mono tabular-nums">
                  {actualFps} fps
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={screenshot}
                  className="bg-black/70 backdrop-blur-sm text-white hover:bg-black/90 hover:text-white border border-white/10"
                  data-tooltip="Screenshot"
                >
                  <Camera className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={toggleFullscreen}
                  className="bg-black/70 backdrop-blur-sm text-white hover:bg-black/90 hover:text-white border border-white/10"
                  data-tooltip={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>

            <div
              className={cn(
                'absolute bottom-0 left-0 right-0 p-3 flex items-center justify-between gap-2 transition-opacity duration-300',
                showControls ? 'opacity-100' : 'opacity-0 pointer-events-none',
              )}
            >
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setInputEnabled((v) => {
                    inputEnabledRef.current = !v;
                    return !v;
                  })
                }
                className={cn(
                  'backdrop-blur-sm border transition-colors',
                  inputEnabled
                    ? 'bg-primary/90 text-primary-foreground hover:bg-primary hover:text-primary-foreground border-primary/30'
                    : 'bg-black/70 text-white/60 hover:bg-black/90 hover:text-white/80 border-white/10',
                )}
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                <span className="text-[11px] font-medium">{inputEnabled ? 'Input On' : 'Input Off'}</span>
              </Button>
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setShowTextInput((v) => !v)}
                  disabled={!streaming}
                  className={cn(
                    'backdrop-blur-sm border transition-colors text-white',
                    showTextInput ? 'bg-primary/90 hover:bg-primary' : 'bg-black/70 hover:bg-black/90',
                  )}
                  data-tooltip="Send text"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="w-[92px]" />
            </div>

            {showTextInput && (
              <div
                className={cn(
                  'absolute bottom-14 left-3 right-3 p-2.5 rounded-lg bg-black/85 backdrop-blur-md border border-white/10 flex items-center gap-2 transition-all duration-300',
                  showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none',
                )}
              >
                <Input
                  autoFocus
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitText();
                    }
                  }}
                  placeholder="Text to type"
                  className="flex-1 h-8 bg-white/10 border-white/20 text-white text-xs placeholder:text-white/40"
                />
                <Button
                  size="icon-sm"
                  onClick={submitText}
                  disabled={!textInput.trim()}
                  variant="default"
                  data-tooltip="Send text"
                >
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            {!inputEnabled && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-md bg-black/80 backdrop-blur-sm border border-white/10">
                <span className="text-[11px] text-white/60">Input Disabled</span>
              </div>
            )}

            {inputAck?.visible && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm border border-white/10">
                <span className={cn('text-[10px] font-mono', inputAck.completed ? 'text-success' : 'text-destructive')}>
                  {inputAck.completed ? '✓' : '✗'} input
                </span>
              </div>
            )}
          </div>
        </Card>
      ) : status === 'idle' || status === 'error' ? (
        <EmptyState
          icon={Monitor}
          title="No screen stream"
          description="Start streaming the device screen with H.264 hardware encoding"
          action={{ label: 'Start Stream', onClick: startStream, disabled: !online, loading: busy }}
        />
      ) : null}
    </div>
  );
}
