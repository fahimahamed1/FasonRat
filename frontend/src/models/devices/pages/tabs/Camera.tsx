import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData, useStreamHealth } from '@/models/devices/hooks';
import { onBinaryEvent, onTypedEvent } from '@/lib/socket-client';
import { clientsApi, filesApi } from '@/models/devices/api';
import type {
  DeviceOutletContext,
  CameraDevice,
  ClientFile,
  CameraStatus,
  StreamHealth,
  TransferProgress,
} from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import {
  DevicePageHeader,
  SectionCard,
  LoadingSkeleton,
  ErrorAlert,
  EmptyState,
} from '@/models/devices/components/shared';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Slider } from '@/components/ui/slider';
import {
  Camera as CameraIcon,
  Image as ImageIcon,
  Video,
  Square,
  Radio,
  Download,
  RefreshCw,
  Maximize2,
  Camera as SnapIcon,
  Trash2,
  ShieldAlert,
} from 'lucide-react';
import { AuthImage, downloadAuthFile } from '@/components/AuthMedia';
import { formatBytes, formatDate, formatDuration, timeAgo } from '@/shared/utils';
import { toast } from '@/components/ui/toast-store';
import { useConfirm } from '@/components/ConfirmDialog';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { PhotoLightbox } from './components/PhotoLightbox';
import { StreamHealthHud } from './components/StreamHealthHud';
import { UploadProgressBar } from './components/UploadProgressBar';
import { BulkActionBar } from '@/components/ui/bulk-action-bar';
import { VideoThumbnail } from '@/components/VideoThumbnail';
import { LoadMoreButton } from '@/components/ui/load-more-button';

const CAMERA_PAGE_SIZE = 24;

interface CameraState {
  cameras: CameraDevice[];
  photos: ClientFile[];
  videos: ClientFile[];
  photosTotal: number;
  videosTotal: number;
  hasPermission: boolean | null;
  status: CameraStatus | null;
}

interface CameraPayload {
  action: string;
  cameras?: CameraDevice[];
  hasPermission?: boolean;
  transferId?: number;
  fileId?: number;
  name?: string;
  size?: number;
  sha256?: string;
  cameraId?: number;
  mimeType?: string;
  intervalMs?: number;
  error?: string;
  rotation?: number;
  torch?: boolean;
  zoom?: number;
  ok?: boolean;
  deduped?: boolean;
  durationMs?: number;
  width?: number;
  height?: number;
  originalAction?: string;
  status?: string;
  streaming?: boolean;
  recording?: boolean;
}

const FLASH_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

const PHOTO_QUALITY_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const VIDEO_QUALITY_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'sd', label: 'SD' },
  { value: 'hd', label: 'HD' },
  { value: 'fhd', label: 'FHD' },
];

const STREAM_RESOLUTIONS = [
  { value: '240p', label: '240p', width: 320, height: 240 },
  { value: '480p', label: '480p', width: 640, height: 480 },
  { value: '720p', label: '720p', width: 1280, height: 720 },
];

const STREAM_FPS = [
  { value: 1, label: '1 FPS', intervalMs: 1000 },
  { value: 2, label: '2 FPS', intervalMs: 500 },
  { value: 5, label: '5 FPS', intervalMs: 200 },
  { value: 10, label: '10 FPS', intervalMs: 100 },
];

const STREAM_JPEG_OPTIONS = [
  { value: 'low', label: 'Low', quality: 40 },
  { value: 'medium', label: 'Medium', quality: 60 },
  { value: 'high', label: 'High', quality: 80 },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'largest', label: 'Largest' },
  { value: 'smallest', label: 'Smallest' },
];

const CAPTURE_TIMEOUT_MS = 60_000;
const RECORD_HEARTBEAT_MS = 30_000;
const PROCESSING_TIMEOUT_MS = 120_000;
const STREAM_HEARTBEAT_MS = 5_000;

const FATAL_ACTIONS = new Set(['capture', 'record_start', 'stream_start', 'switch_camera']);
const ACCESSORY_ACTIONS = new Set(['torch', 'zoom']);
const STOP_ACTIONS = new Set(['record_stop', 'stream_stop']);

export default function CameraPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();

  const [captureCamId, setCaptureCamId] = useState(0);
  const [flash, setFlash] = useState('auto');
  const [photoQuality, setPhotoQuality] = useState('auto');
  const [videoQuality, setVideoQuality] = useState('auto');
  const [audio, setAudio] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);

  const [streamCamId, setStreamCamId] = useState(0);
  const [streamResolution, setStreamResolution] = useState('240p');
  const [streamFps, setStreamFps] = useState(5);
  const [streamJpeg, setStreamJpeg] = useState('low');
  const [streaming, setStreaming] = useState(false);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [streamRotation, setStreamRotation] = useState(0);
  const [activeTransferId, setActiveTransferId] = useState<number | null>(null);

  const [accessoryError, setAccessoryError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [uploadProgress, setUploadProgress] = useState<TransferProgress | null>(null);
  const [processingVideo, setProcessingVideo] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [lightIndex, setLightIndex] = useState(-1);
  const [sort, setSort] = useState<'newest' | 'oldest' | 'largest' | 'smallest'>('newest');
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [selectedPhotos, setSelectedPhotos] = useState<Set<number>>(new Set());
  const [selectedVideos, setSelectedVideos] = useState<Set<number>>(new Set());

  const [visiblePhotoCount, setVisiblePhotoCount] = useState(CAMERA_PAGE_SIZE);
  const [visibleVideoCount, setVisibleVideoCount] = useState(CAMERA_PAGE_SIZE);

  const streamCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const frameDimsRef = useRef<{ w: number; h: number } | null>(null);
  const recordingRef = useRef(false);
  const streamingRef = useRef(false);
  const capturingRef = useRef(false);
  const hasFirstFrameRef = useRef(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const zoomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const decodingRef = useRef(false);

  const rotationRef = useRef(0);
  const mirrorRef = useRef(false);
  const activeTransferIdRef = useRef<number | null>(null);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);
  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);
  useEffect(() => {
    capturingRef.current = capturing;
  }, [capturing]);
  useEffect(() => {
    rotationRef.current = streamRotation;
  }, [streamRotation]);
  useEffect(() => {
    mirrorRef.current = streamCamId === 1;
  }, [streamCamId]);
  useEffect(() => {
    activeTransferIdRef.current = activeTransferId;
  }, [activeTransferId]);

  const streamHealth = useStreamHealth(streaming);
  const { reset: resetStreamHealth, registerFrame: registerStreamFrame } = streamHealth;
  const { confirm, dialog: confirmDialog } = useConfirm();

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary } = useDeviceData<
    CameraState,
    CameraPayload
  >({
    clientId,
    page: 'camera',
    eventName: 'client:camera',
    extractSnapshot: (d) => ({
      cameras: Array.isArray(d.cameras) ? d.cameras : [],
      photos: Array.isArray(d.photos) ? d.photos : [],
      videos: Array.isArray(d.videos) ? d.videos : [],
      photosTotal: typeof d.photosTotal === 'number' ? d.photosTotal : Array.isArray(d.photos) ? d.photos.length : 0,
      videosTotal: typeof d.videosTotal === 'number' ? d.videosTotal : Array.isArray(d.videos) ? d.videos.length : 0,
      hasPermission: d.permission === true || d.permission === false ? d.permission : null,
      status: d.status && typeof d.status === 'object' ? (d.status as CameraStatus) : null,
    }),
    initialValue: {
      cameras: [],
      photos: [],
      videos: [],
      photosTotal: 0,
      videosTotal: 0,
      hasPermission: null,
      status: null,
    },
    skipRefreshOnActions: new Set([
      'list',
      'status',
      'capture',
      'capture_end',
      'record_start',
      'record_stop',
      'record_end',
      'stream_start',
      'stream_stop',
      'switch_camera',
      'stream_error',
      'torch',
      'zoom',
    ]),
    reducer: (s, p) => {
      if (p.action === 'list' && p.cameras)
        return { ...s, cameras: p.cameras, hasPermission: p.hasPermission ?? s.hasPermission };
      if (p.action === 'capture_end' && p.fileId) {
        const f: ClientFile = {
          id: p.fileId,
          originalName: p.name ?? 'capture',
          mimeType: p.mimeType ?? 'image/jpeg',
          fileSize: p.size ?? 0,
          createdAt: new Date().toISOString(),
          fileType: 'photo',
          sha256: p.sha256,
          width: p.width,
          height: p.height,
        };
        return {
          ...s,
          photos: [f, ...s.photos.filter((x) => x.id !== f.id)],
          photosTotal: s.photosTotal + (p.deduped ? 0 : 1),
        };
      }
      if (p.action === 'record_end' && p.fileId) {
        const f: ClientFile = {
          id: p.fileId,
          originalName: p.name ?? 'video',
          mimeType: p.mimeType ?? 'video/mp4',
          fileSize: p.size ?? 0,
          createdAt: new Date().toISOString(),
          fileType: 'video',
          sha256: p.sha256,
          durationMs: p.durationMs,
          width: p.width,
          height: p.height,
        };
        return {
          ...s,
          videos: [f, ...s.videos.filter((x) => x.id !== f.id)],
          videosTotal: s.videosTotal + (p.deduped ? 0 : 1),
        };
      }
      if (p.action === 'status') return { ...s, status: p as unknown as CameraStatus };
      return s;
    },
  });

  useEffect(() => {
    const unsub = onTypedEvent('client:camera', (cid: string, p: CameraPayload) => {
      if (cid !== clientId) return;
      if (p.action === 'stream_start') {
        setStreaming(true);
        setSwitching(false);
        setHasFirstFrame(false);
        hasFirstFrameRef.current = false;
        if (typeof p.rotation === 'number') setStreamRotation(p.rotation);
        if (typeof p.cameraId === 'number') setStreamCamId(p.cameraId);
        if (typeof p.transferId === 'number') setActiveTransferId(p.transferId);
        if (typeof p.torch === 'boolean') setTorch(p.torch);
        if (typeof p.zoom === 'number') setZoom(p.zoom);
        if (typeof p.intervalMs === 'number' && p.intervalMs > 0) {
          const matched = STREAM_FPS.find((f) => f.intervalMs === p.intervalMs);
          if (matched) setStreamFps(matched.value);
        }
        setFatalError(null);
      } else if (p.action === 'stream_stop') {
        setStreaming(false);
        setActiveTransferId(null);
        setHasFirstFrame(false);
        hasFirstFrameRef.current = false;
      } else if (p.action === 'record_start') {
        setRecording(true);
        setRecordDuration(0);
      } else if (p.action === 'record_stop') {
        setRecording(false);
        setProcessingVideo(true);
        if (processingTimerRef.current) clearTimeout(processingTimerRef.current);
        processingTimerRef.current = setTimeout(() => {
          setProcessingVideo(false);
          setFatalError('Video processing timed out');
        }, PROCESSING_TIMEOUT_MS);
      } else if (p.action === 'capture_end') {
        setCapturing(false);
        setUploadProgress(null);
        if (captureTimerRef.current) {
          clearTimeout(captureTimerRef.current);
          captureTimerRef.current = null;
        }
        if (p.fileId) {
          toast.success('Photo captured');
        }
      } else if (p.action === 'record_end') {
        if (processingTimerRef.current) {
          clearTimeout(processingTimerRef.current);
          processingTimerRef.current = null;
        }
        setRecording(false);
        setProcessingVideo(false);
        setUploadProgress(null);
        if (p.fileId) {
          toast.success('Video recorded');
        }
      } else if (p.action === 'error' && p.error) {
        const originalAction = p.originalAction;
        const ctx = originalAction ? ` (${originalAction})` : '';
        toast.error('Camera error', `${p.error}${ctx}`);
        if (originalAction && ACCESSORY_ACTIONS.has(originalAction)) {
          setAccessoryError(p.error);
          setTimeout(() => setAccessoryError(null), 4000);
          if (originalAction === 'torch') setTorch((prev) => !prev);
        } else if (originalAction && STOP_ACTIONS.has(originalAction)) {
          if (originalAction === 'record_stop') {
            setRecording(false);
            setProcessingVideo(false);
          } else {
            setStreaming(false);
            setActiveTransferId(null);
            setTorch(false);
            setHasFirstFrame(false);
            hasFirstFrameRef.current = false;
          }
        } else {
          setFatalError(p.error);
          if (!originalAction || FATAL_ACTIONS.has(originalAction)) {
            setCapturing(false);
            setRecording(false);
            setStreaming(false);
            setSwitching(false);
            setProcessingVideo(false);
            setUploadProgress(null);
            if (processingTimerRef.current) {
              clearTimeout(processingTimerRef.current);
              processingTimerRef.current = null;
            }
          }
        }
      }
    });
    return unsub;
  }, [clientId]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        send('camera', 'list').catch(() => {});
      },
      clientId,
    );
    return unsub;
  }, [clientId, send]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:disconnect',
      (cid: string) => {
        if (cid !== clientId) return;
        setCapturing(false);
        setRecording(false);
        setStreaming(false);
        setSwitching(false);
        setProcessingVideo(false);
        setUploadProgress(null);
        setActiveTransferId(null);
        setTorch(false);
        setHasFirstFrame(false);
        hasFirstFrameRef.current = false;
        setFatalError('Device disconnected');
        if (captureTimerRef.current) {
          clearTimeout(captureTimerRef.current);
          captureTimerRef.current = null;
        }
        if (processingTimerRef.current) {
          clearTimeout(processingTimerRef.current);
          processingTimerRef.current = null;
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useEffect(() => {
    if (recording) {
      recordTimerRef.current = setInterval(() => setRecordDuration((d) => d + 1), 1000);
      recordHeartbeatRef.current = setInterval(() => {
        if (recordingRef.current) send('camera', 'status', {}).catch(() => {});
      }, RECORD_HEARTBEAT_MS);
    } else {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (recordHeartbeatRef.current) {
        clearInterval(recordHeartbeatRef.current);
        recordHeartbeatRef.current = null;
      }
      setRecordDuration(0);
    }
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (recordHeartbeatRef.current) clearInterval(recordHeartbeatRef.current);
    };
  }, [recording, send]);

  const streamHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (streaming) {
      streamHeartbeatRef.current = setInterval(() => {
        if (streamingRef.current) send('camera', 'status', {}).catch(() => {});
      }, STREAM_HEARTBEAT_MS);
    } else {
      if (streamHeartbeatRef.current) {
        clearInterval(streamHeartbeatRef.current);
        streamHeartbeatRef.current = null;
      }
    }
    return () => {
      if (streamHeartbeatRef.current) clearInterval(streamHeartbeatRef.current);
    };
  }, [streaming, send]);

  const { cameras, photos, videos, hasPermission, status, photosTotal, videosTotal } = data;

  useEffect(() => {
    if (online && cameras.length === 0) send('camera', 'list').catch(() => {});
  }, [online, cameras.length, send]);

  useAutoFetch({
    hasData: cameras.length > 0,
    commandStatus,
    fetchFn: async () => {
      if (online) await send('camera', 'list').catch(() => {});
    },
  });

  const sortedPhotos = useMemo(() => {
    const arr = [...photos];
    arr.sort((a, b) => {
      switch (sort) {
        case 'oldest':
          return new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();
        case 'largest':
          return (b.fileSize ?? 0) - (a.fileSize ?? 0);
        case 'smallest':
          return (a.fileSize ?? 0) - (b.fileSize ?? 0);
        default:
          return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
      }
    });
    return arr;
  }, [photos, sort]);

  const sortedVideos = useMemo(() => {
    const arr = [...videos];
    arr.sort((a, b) => {
      switch (sort) {
        case 'oldest':
          return new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();
        case 'largest':
          return (b.fileSize ?? 0) - (a.fileSize ?? 0);
        case 'smallest':
          return (a.fileSize ?? 0) - (b.fileSize ?? 0);
        default:
          return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
      }
    });
    return arr;
  }, [videos, sort]);

  const listCameras = useCallback(async () => {
    setFatalError(null);
    try {
      await send('camera', 'list');
    } catch {
      setFatalError('Failed to detect cameras.');
    }
  }, [send]);

  useRefreshShortcut(listCameras);

  const capture = useCallback(async () => {
    setFatalError(null);
    setCapturing(true);
    try {
      await send('camera', 'capture', { camera: captureCamId, flash, quality: photoQuality });
      if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
      captureTimerRef.current = setTimeout(() => {
        if (capturingRef.current) {
          setCapturing(false);
          setFatalError('Capture timed out');
        }
      }, CAPTURE_TIMEOUT_MS);
    } catch {
      setCapturing(false);
      setFatalError('Capture failed');
    }
  }, [send, captureCamId, flash, photoQuality]);

  const startRecord = useCallback(async () => {
    setFatalError(null);
    setRecording(true);
    try {
      await send('camera', 'record_start', { camera: captureCamId, quality: videoQuality, audio });
    } catch {
      setRecording(false);
      setFatalError('Record failed');
    }
  }, [send, captureCamId, videoQuality, audio]);

  const stopRecord = useCallback(async () => {
    try {
      await send('camera', 'record_stop');
    } catch {}
    setRecording(false);
  }, [send]);

  const startStream = useCallback(async () => {
    setFatalError(null);
    setTorch(false);
    setZoom(1.0);
    setStreamRotation(0);
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    resetStreamHealth();
    frameDimsRef.current = null;
    const res = STREAM_RESOLUTIONS.find((r) => r.value === streamResolution)!;
    const fps = STREAM_FPS.find((f) => f.value === streamFps)!;
    const jpeg = STREAM_JPEG_OPTIONS.find((j) => j.value === streamJpeg)!;
    try {
      await send('camera', 'stream_start', {
        camera: streamCamId,
        quality: jpeg.quality,
        intervalMs: fps.intervalMs,
        width: res.width,
        height: res.height,
      });
    } catch {
      setFatalError('Stream failed');
    }
  }, [send, streamCamId, streamResolution, streamFps, streamJpeg, resetStreamHealth]);

  const stopStream = useCallback(async () => {
    try {
      await send('camera', 'stream_stop');
    } catch {}
    setStreaming(false);
    setActiveTransferId(null);
    setTorch(false);
    frameDimsRef.current = null;
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    resetStreamHealth();
  }, [send, resetStreamHealth]);

  const toggleTorch = useCallback(async () => {
    const next = !torch;
    setTorch(next);
    try {
      await send('camera', 'torch', { enabled: next });
    } catch {
      setTorch(false);
    }
  }, [send, torch]);

  const changeZoom = useCallback(
    (v: number) => {
      setZoom(v);
      if (zoomDebounceRef.current) clearTimeout(zoomDebounceRef.current);
      zoomDebounceRef.current = setTimeout(() => {
        if (!streamingRef.current) return;
        send('camera', 'zoom', { ratio: v }).catch(() => {});
      }, 200);
    },
    [send],
  );

  const switchCamera = useCallback(async () => {
    const other = streamCamId === 0 ? 1 : 0;
    const res = STREAM_RESOLUTIONS.find((r) => r.value === streamResolution)!;
    const fps = STREAM_FPS.find((f) => f.value === streamFps)!;
    const jpeg = STREAM_JPEG_OPTIONS.find((j) => j.value === streamJpeg)!;
    setSwitching(true);

    try {
      await send('camera', 'switch_camera', {
        camera: other,
        quality: jpeg.quality,
        intervalMs: fps.intervalMs,
        width: res.width,
        height: res.height,
      });
    } catch (err: unknown) {
      setSwitching(false);
      setFatalError(err instanceof Error ? err.message : 'Failed to switch camera');
    }
  }, [send, streamCamId, streamResolution, streamFps, streamJpeg]);

  const takeSnapshot = useCallback(async () => {
    if (!streamingRef.current || !hasFirstFrameRef.current) return;
    const canvas = streamCanvasRef.current;
    if (!canvas) return;
    const wasMirrored = mirrorRef.current;
    if (wasMirrored) {
      const tmp = document.createElement('canvas');
      tmp.width = canvas.width;
      tmp.height = canvas.height;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.translate(tmp.width, 0);
        tctx.scale(-1, 1);
        tctx.drawImage(canvas, 0, 0);
        const jpegQualityMirror = (STREAM_JPEG_OPTIONS.find((j) => j.value === streamJpeg)?.quality ?? 85) / 100;
        tmp.toBlob(
          async (blob) => {
            if (!blob) return;
            try {
              await filesApi.snapshot(clientId, blob);
              await refresh();
            } catch (err: unknown) {
              setFatalError(err instanceof Error ? err.message : 'Snapshot save failed');
            }
          },
          'image/jpeg',
          jpegQualityMirror,
        );
        return;
      }
    }

    const jpegQuality = (STREAM_JPEG_OPTIONS.find((j) => j.value === streamJpeg)?.quality ?? 85) / 100;
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        try {
          await filesApi.snapshot(clientId, blob);
          await refresh();
        } catch (err: unknown) {
          setFatalError(err instanceof Error ? err.message : 'Snapshot save failed');
        }
      },
      'image/jpeg',
      jpegQuality,
    );
  }, [clientId, refresh, streamJpeg]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.();
  }, []);

  useEffect(() => {
    if (!streaming) return;
    const predicate = (meta: Record<string, unknown>) => {
      const tid = activeTransferIdRef.current;

      if (tid === null) return false;
      const metaTid = Number(meta.transferId);
      if (!Number.isFinite(metaTid) || metaTid <= 0) return true;
      return metaTid === tid;
    };
    const unsub = onBinaryEvent(
      'client:camera_stream',
      async (cid, _meta, binary) => {
        if (cid !== clientId) return;
        if (decodingRef.current) return;
        const canvas = streamCanvasRef.current;
        if (!canvas) return;
        decodingRef.current = true;
        try {
          const blob = new Blob([binary], { type: 'image/jpeg' });
          let bitmap: ImageBitmap | null = null;
          try {
            bitmap = await createImageBitmap(blob);
          } catch {
            bitmap = null;
          }
          if (!bitmap) {
            const url = URL.createObjectURL(blob);
            const img = new Image();
            try {
              await new Promise<void>((resolve, reject) => {
                img.onload = () => resolve();
                img.onerror = () => reject(new Error('decode failed'));
                img.src = url;
              });
              const dpr = Math.min(window.devicePixelRatio || 1, 2);
              const w = img.naturalWidth;
              const h = img.naturalHeight;
              const rot = ((rotationRef.current % 360) + 360) % 360;
              const swap = rot === 90 || rot === 270;
              const cw = swap ? h : w;
              const ch = swap ? w : h;
              const dims = frameDimsRef.current;
              if (!dims || dims.w !== cw || dims.h !== ch) {
                canvas.width = cw * dpr;
                canvas.height = ch * dpr;
                canvas.style.width = `${cw}px`;
                canvas.style.height = `${ch}px`;
                frameDimsRef.current = { w: cw, h: ch };
              }
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.save();
                ctx.scale(dpr, dpr);
                ctx.translate(canvas.width / (2 * dpr), canvas.height / (2 * dpr));
                ctx.rotate((rot * Math.PI) / 180);
                if (mirrorRef.current) ctx.scale(-1, 1);
                ctx.drawImage(img, -w / 2, -h / 2);
                ctx.restore();
              }
            } finally {
              URL.revokeObjectURL(url);
            }
          } else {
            try {
              const rot = ((rotationRef.current % 360) + 360) % 360;
              const swap = rot === 90 || rot === 270;
              const w = swap ? bitmap.height : bitmap.width;
              const h = swap ? bitmap.width : bitmap.height;
              const dpr = Math.min(window.devicePixelRatio || 1, 2);
              const dims = frameDimsRef.current;
              if (!dims || dims.w !== w || dims.h !== h) {
                canvas.width = w * dpr;
                canvas.height = h * dpr;
                canvas.style.width = `${w}px`;
                canvas.style.height = `${h}px`;
                frameDimsRef.current = { w, h };
              }
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.save();
                ctx.scale(dpr, dpr);
                ctx.translate(w / 2, h / 2);
                ctx.rotate((rot * Math.PI) / 180);
                if (mirrorRef.current) ctx.scale(-1, 1);
                ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
                ctx.restore();
              }
            } finally {
              bitmap.close();
            }
          }
          registerStreamFrame(binary.byteLength);
          if (!hasFirstFrameRef.current) {
            hasFirstFrameRef.current = true;
            setHasFirstFrame(true);
          }
        } catch {
        } finally {
          decodingRef.current = false;
        }
      },
      predicate,
    );
    return unsub;
  }, [streaming, clientId, registerStreamFrame]);

  useEffect(() => {
    const fireKeepalive = (type: string, action: string) => {
      const token = localStorage.getItem('auth-token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      try {
        fetch(`/api/cmd/${clientId}/${type}/${action}`, {
          method: 'POST',
          body: JSON.stringify({}),
          keepalive: true,
          headers,
        }).catch(() => {});
      } catch {}
    };
    const onBeforeUnload = () => {
      if (recordingRef.current && clientId) fireKeepalive('camera', 'record_stop');
      if (streamingRef.current && clientId) fireKeepalive('camera', 'stream_stop');
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') onBeforeUnload();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [clientId]);

  useEffect(() => {
    return () => {
      if (recordingRef.current && clientId) send('camera', 'record_stop').catch(() => {});
      if (streamingRef.current && clientId) send('camera', 'stream_stop').catch(() => {});
      if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
      if (processingTimerRef.current) clearTimeout(processingTimerRef.current);
      if (zoomDebounceRef.current) clearTimeout(zoomDebounceRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (recordHeartbeatRef.current) clearInterval(recordHeartbeatRef.current);
      if (streamHeartbeatRef.current) clearInterval(streamHeartbeatRef.current);
    };
  }, [clientId, send]);

  useEffect(() => {
    setRecording(false);
    setStreaming(false);
    setCapturing(false);
    setSwitching(false);
    setProcessingVideo(false);
    setUploadProgress(null);
    setFatalError(null);
    setAccessoryError(null);
    setActiveTransferId(null);
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    recordingRef.current = false;
    streamingRef.current = false;
    capturingRef.current = false;
    decodingRef.current = false;
    setRecordDuration(0);
    setSelectedPhotos(new Set());
    setSelectedVideos(new Set());

    setVisiblePhotoCount(CAMERA_PAGE_SIZE);
    setVisibleVideoCount(CAMERA_PAGE_SIZE);
  }, [clientId]);

  const deletePhoto = useCallback(
    async (fileId: number) => {
      const ok = await confirm({
        title: 'Delete photo',
        description: 'Delete this photo? This cannot be undone.',
        confirmLabel: 'Delete',
        variant: 'destructive',
      });
      if (!ok) return;
      try {
        await clientsApi.deleteFile(clientId, fileId);
        setSelectedPhotos((s) => {
          const n = new Set(s);
          n.delete(fileId);
          return n;
        });
        refresh();
      } catch (err: unknown) {
        setFatalError(err instanceof Error ? err.message : 'Delete failed');
      }
    },
    [clientId, refresh, confirm],
  );

  const deleteVideo = useCallback(
    async (fileId: number) => {
      const ok = await confirm({
        title: 'Delete video',
        description: 'Delete this video? This cannot be undone.',
        confirmLabel: 'Delete',
        variant: 'destructive',
      });
      if (!ok) return;
      try {
        await clientsApi.deleteFile(clientId, fileId);
        setSelectedVideos((s) => {
          const n = new Set(s);
          n.delete(fileId);
          return n;
        });
        refresh();
      } catch (err: unknown) {
        setFatalError(err instanceof Error ? err.message : 'Delete failed');
      }
    },
    [clientId, refresh, confirm],
  );

  const clearAllPhotos = useCallback(async () => {
    const ok = await confirm({
      title: 'Delete all photos',
      description: `Delete all ${photosTotal} photos? This cannot be undone.`,
      confirmLabel: 'Delete All',
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      await clientsApi.clearFilesByType(clientId, 'photo');
      setSelectedPhotos(new Set());
      await refresh();
    } catch {
      setFatalError('Clear failed');
    }
  }, [clientId, photosTotal, refresh, confirm]);

  const clearAllVideos = useCallback(async () => {
    const ok = await confirm({
      title: 'Delete all videos',
      description: `Delete all ${videosTotal} videos? This cannot be undone.`,
      confirmLabel: 'Delete All',
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      await clientsApi.clearFilesByType(clientId, 'video');
      setSelectedVideos(new Set());
      await refresh();
    } catch {
      setFatalError('Clear failed');
    }
  }, [clientId, videosTotal, refresh, confirm]);

  const batchDeletePhotos = useCallback(async () => {
    const ok = await confirm({
      title: 'Delete photos',
      description: `Delete ${selectedPhotos.size} photos?`,
      confirmLabel: 'Delete',
      variant: 'destructive',
    });
    if (!ok) return;
    const ids = Array.from(selectedPhotos);

    const results = await Promise.allSettled(ids.map((id) => clientsApi.deleteFile(clientId, id)));
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    if (failed === 0) {
      toast.success(`Deleted ${succeeded} photo${succeeded === 1 ? '' : 's'}`);
    } else if (succeeded === 0) {
      toast.error('Delete failed', `Couldn't delete any of the ${failed} photos.`);
    } else {
      toast.warning('Partial delete', `${succeeded} deleted, ${failed} failed.`);
    }
    setSelectedPhotos(new Set());
    refresh();
  }, [clientId, selectedPhotos, refresh, confirm]);

  const togglePhotoSelect = useCallback((id: number) => {
    setSelectedPhotos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const busy = capturing || recording || streaming || switching;
  const camOptions = cameras.map((c) => ({ value: c.id, label: c.name || `Camera ${c.id}` }));
  const currentCam = cameras.find((c) => c.id === streamCamId);
  const combinedError = fatalError || (error ? error : null);

  const effectiveHealth: StreamHealth = streaming
    ? {
        ...streamHealth,
        backpressured: status?.backpressured,
        effectiveIntervalMs: status?.effectiveIntervalMs,
        effectiveQuality: status?.effectiveQuality,
      }
    : { fps: 0, bandwidthKBps: 0, lastFrameAgoMs: 0, totalFrames: 0, quality: 'stale' };

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Camera"
        subtitle={`${cameras.length} cameras · ${photosTotal} photos · ${videosTotal} videos${lastUpdated ? ` · Updated ${timeAgo(lastUpdated)}` : ''}`}
        actions={[
          { label: 'Detect', icon: RefreshCw, onClick: listCameras, disabled: loading || !online, variant: 'outline' },
        ]}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
        badge={streaming ? { label: 'Streaming', variant: 'live', dot: true } : undefined}
      />

      {hasPermission === false && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/20 bg-warning/10 p-3.5 text-warning">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium">Camera permission not granted</p>
            <p className="text-xs text-warning/80 mt-0.5">
              Captures and streams fail until camera permission is granted on the device.
            </p>
          </div>
        </div>
      )}

      {(combinedError || accessoryError) && (
        <ErrorAlert
          message={(combinedError || accessoryError)!}
          onRetry={() => {
            setFatalError(null);
            setAccessoryError(null);
            refresh();
          }}
        />
      )}

      {uploadProgress && <UploadProgressBar progress={uploadProgress} />}
      {processingVideo && !uploadProgress && (
        <div className="flex items-center gap-2 rounded-md border border-hairline bg-card px-3 py-2 text-xs text-muted-foreground">
          <div className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/30 border-t-primary animate-spin" />
          Processing video on device...
        </div>
      )}

      {loading && !error ? (
        <LoadingSkeleton rows={4} />
      ) : cameras.length === 0 ? (
        <EmptyState
          icon={CameraIcon}
          title="No cameras detected"
          description="Click Detect to list cameras"
          action={{
            label: 'Detect Cameras',
            onClick: listCameras,
            disabled: loading || !online,
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <>
          <SectionCard title="Capture & Record" icon={CameraIcon}>
            <div className="space-y-3">
              {cameras.length > 1 && (
                <Tabs>
                  <TabsList variant="pill">
                    {cameras.map((c) => (
                      <TabsTrigger
                        key={c.id}
                        variant="pill"
                        active={captureCamId === c.id}
                        onClick={() => setCaptureCamId(c.id)}
                      >
                        {c.name || `Camera ${c.id}`}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <Field label="Camera">
                  <Select
                    value={captureCamId}
                    onChange={(e) => setCaptureCamId(Number(e.target.value))}
                    disabled={busy || !online}
                    options={camOptions}
                    className="h-8 text-xs"
                  />
                </Field>
                <Field label="Flash">
                  <Select
                    value={flash}
                    onChange={(e) => setFlash(e.target.value)}
                    disabled={busy || !online}
                    options={FLASH_OPTIONS}
                    className="h-8 text-xs"
                  />
                </Field>
                <Field label="Photo Quality">
                  <Select
                    value={photoQuality}
                    onChange={(e) => setPhotoQuality(e.target.value)}
                    disabled={busy || !online}
                    options={PHOTO_QUALITY_OPTIONS}
                    className="h-8 text-xs"
                  />
                </Field>
                <Field label="Video Quality">
                  <Select
                    value={videoQuality}
                    onChange={(e) => setVideoQuality(e.target.value)}
                    disabled={busy || !online}
                    options={VIDEO_QUALITY_OPTIONS}
                    className="h-8 text-xs"
                  />
                </Field>
                <Field label="Audio">
                  <Select
                    value={audio ? 'on' : 'off'}
                    onChange={(e) => setAudio(e.target.value === 'on')}
                    disabled={busy || !online}
                    options={[
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' },
                    ]}
                    className="h-8 text-xs"
                  />
                </Field>
              </div>
              <div className="flex gap-2 flex-wrap pt-2 border-t border-hairline">
                <Button onClick={capture} disabled={busy || !online} size="sm" loading={capturing}>
                  {!capturing && <ImageIcon className="h-4 w-4" />}
                  {capturing ? 'Capturing...' : 'Capture Photo'}
                </Button>
                {recording ? (
                  <Button onClick={stopRecord} variant="destructive" size="sm">
                    <Square className="h-4 w-4 fill-current" />
                    Stop · <span className="tabular-nums">{formatDuration(recordDuration)}</span>
                  </Button>
                ) : (
                  <Button onClick={startRecord} disabled={busy || !online} variant="outline" size="sm">
                    <Video className="h-4 w-4" /> Start Recording
                  </Button>
                )}
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Live Stream" icon={Radio}>
            {!streaming ? (
              <div className="space-y-3">
                {cameras.length > 1 && (
                  <Tabs>
                    <TabsList variant="pill">
                      {cameras.map((c) => (
                        <TabsTrigger
                          key={c.id}
                          variant="pill"
                          active={streamCamId === c.id}
                          onClick={() => setStreamCamId(c.id)}
                          disabled={busy || !online}
                        >
                          {c.name || `Camera ${c.id}`}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Field label="Camera">
                    <Select
                      value={streamCamId}
                      onChange={(e) => setStreamCamId(Number(e.target.value))}
                      disabled={busy || !online}
                      options={camOptions}
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="Resolution">
                    <Select
                      value={streamResolution}
                      onChange={(e) => setStreamResolution(e.target.value)}
                      disabled={busy || !online}
                      options={STREAM_RESOLUTIONS.map((r) => ({ value: r.value, label: r.label }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="Frame Rate">
                    <Select
                      value={streamFps}
                      onChange={(e) => setStreamFps(Number(e.target.value))}
                      disabled={busy || !online}
                      options={STREAM_FPS.map((f) => ({ value: f.value, label: f.label }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="JPEG Quality">
                    <Select
                      value={streamJpeg}
                      onChange={(e) => setStreamJpeg(e.target.value)}
                      disabled={busy || !online}
                      options={STREAM_JPEG_OPTIONS.map((j) => ({ value: j.value, label: j.label }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                </div>
                <div className="pt-2 border-t border-hairline">
                  <Button onClick={startStream} disabled={busy || !online} size="sm">
                    <Radio className="h-4 w-4" /> Start Stream
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  ref={containerRef}
                  className="relative isolate rounded-lg overflow-hidden bg-black flex items-center justify-center border border-hairline"
                  style={{ minHeight: '300px', maxHeight: '500px' }}
                >
                  <canvas
                    ref={streamCanvasRef}
                    className="max-w-full max-h-full"
                    style={{ display: hasFirstFrame ? 'block' : 'none' }}
                  />
                  {!hasFirstFrame && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="flex flex-col items-center gap-2 text-white/60">
                        <div className="h-8 w-8 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                        <p className="text-xs">Waiting for first frame...</p>
                      </div>
                    </div>
                  )}
                  <StreamHealthHud health={effectiveHealth} />
                  {switching && (
                    <Badge variant="warning" className="absolute top-2 right-2 text-[10px]" dot>
                      Switching...
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="absolute bottom-2 right-2 bg-black/40 hover:bg-black/60 text-white"
                    onClick={toggleFullscreen}
                    data-tooltip="Fullscreen"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-hairline">
                  {cameras.length > 1 && (
                    <Button onClick={switchCamera} variant="outline" size="sm" disabled={switching}>
                      <RefreshCw className={`h-4 w-4 ${switching ? 'animate-spin' : ''}`} /> Switch
                    </Button>
                  )}
                  <Button onClick={takeSnapshot} variant="outline" size="sm" data-tooltip="Save current frame as photo">
                    <SnapIcon className="h-4 w-4" /> Snapshot
                  </Button>
                  {currentCam?.hasFlash && (
                    <Button onClick={toggleTorch} variant={torch ? 'default' : 'outline'} size="sm">
                      {torch ? 'Torch On' : 'Torch Off'}
                    </Button>
                  )}
                  <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                    <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                      Zoom {zoom.toFixed(1)}x
                    </span>
                    <Slider
                      min={1}
                      max={currentCam?.maxZoom ?? 8}
                      step={0.1}
                      value={zoom}
                      onValueChange={changeZoom}
                      className="flex-1"
                    />
                  </div>
                  <Button onClick={stopStream} variant="destructive" size="sm">
                    <Square className="h-4 w-4 fill-current" /> Stop Stream
                  </Button>
                </div>
              </div>
            )}
          </SectionCard>

          {status && (status.recording || status.streaming || status.capturing) && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted/40 border border-hairline text-xs text-muted-foreground">
              <Radio className="h-3 w-3 text-live" />
              <span>
                Device status: {status.capturing ? 'capturing · ' : ''}
                {status.recording ? 'recording · ' : ''}
                {status.streaming ? 'streaming' : ''}
                {status.providerReady ? ' · provider ready' : ' · provider offline'}
              </span>
            </div>
          )}

          {photosTotal > 0 && (
            <SectionCard
              title={`Photos (${photosTotal})`}
              icon={ImageIcon}
              actions={
                <div className="flex items-center gap-1.5">
                  <Select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as typeof sort)}
                    options={SORT_OPTIONS}
                    className="h-8 text-xs"
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="hover:text-destructive"
                    onClick={clearAllPhotos}
                    data-tooltip="Clear all photos"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              }
            >
              <BulkActionBar
                selectedCount={selectedPhotos.size}
                totalCount={photosTotal}
                onSelectAll={() => setSelectedPhotos(new Set(sortedPhotos.map((p) => p.id)))}
                onClear={() => setSelectedPhotos(new Set())}
                onDelete={batchDeletePhotos}
              />
              {}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {sortedPhotos.slice(0, visiblePhotoCount).map((photo, i) => {
                  const selected = selectedPhotos.has(photo.id);
                  return (
                    <div
                      key={photo.id}
                      className={`group relative rounded-md overflow-hidden border border-hairline transition-all hover:border-primary/30 ${selected ? 'ring-2 ring-primary' : ''}`}
                    >
                      <button
                        className="absolute inset-0 z-0"
                        onClick={() => setLightIndex(i)}
                        aria-label="Open photo"
                      />
                      <AuthImage
                        src={`/api/files/photos/${clientId}/${photo.id}`}
                        alt={photo.originalName}
                        className="w-full h-24 object-cover cursor-pointer relative z-0"
                      />
                      <div className="absolute inset-0 z-10 flex flex-col justify-between p-1.5 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-b from-black/40 via-transparent to-black/60 pointer-events-none">
                        <div className="flex items-center justify-between pointer-events-auto">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePhotoSelect(photo.id);
                            }}
                            className={`h-5 w-5 rounded border-2 flex items-center justify-center ${selected ? 'bg-primary border-primary' : 'bg-black/40 border-white/60'}`}
                          >
                            {selected && <span className="text-white text-[10px]">✓</span>}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-white text-[10px] pointer-events-auto">
                          <span className="tabular-nums">{formatBytes(photo.fileSize)}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deletePhoto(photo.id);
                            }}
                            className="hover:text-destructive"
                            data-tooltip="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {visiblePhotoCount < sortedPhotos.length && (
                <LoadMoreButton
                  visible={visiblePhotoCount}
                  total={sortedPhotos.length}
                  onLoadMore={() => setVisiblePhotoCount((c) => c + CAMERA_PAGE_SIZE)}
                />
              )}
            </SectionCard>
          )}

          {videosTotal > 0 && (
            <SectionCard
              title={`Videos (${videosTotal})`}
              icon={Video}
              actions={
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="hover:text-destructive"
                    onClick={clearAllVideos}
                    data-tooltip="Clear all videos"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {sortedVideos.slice(0, visibleVideoCount).map((video, i) => {
                  const selected = selectedVideos.has(video.id);
                  return (
                    <div
                      key={video.id}
                      className={`flex items-center gap-3 p-2 rounded-md border border-hairline transition-all hover:border-primary/30 ${selected ? 'ring-2 ring-primary' : ''}`}
                    >
                      <button className="shrink-0 relative group" onClick={() => setLightIndex(photos.length + i)}>
                        <VideoThumbnail
                          src={`/api/files/videos/${clientId}/${video.id}`}
                          className="h-16 w-24 rounded"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">{video.originalName}</p>
                        <p className="text-[10px] text-muted-foreground tabular-nums">
                          {formatBytes(video.fileSize)}
                          {video.width && video.height ? ` · ${video.width}×${video.height}` : ''}
                          {video.durationMs ? ` · ${Math.round(video.durationMs / 1000)}s` : ''}
                          {video.createdAt ? ` · ${formatDate(video.createdAt).split(',')[0]}` : ''}
                        </p>
                        <div className="flex items-center gap-1 mt-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 text-xs"
                            onClick={() =>
                              downloadAuthFile(`/api/files/videos/${clientId}/${video.id}`, video.originalName)
                            }
                          >
                            <Download className="h-3 w-3" /> Download
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 text-xs hover:text-destructive"
                            onClick={() => deleteVideo(video.id)}
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {visibleVideoCount < sortedVideos.length && (
                <LoadMoreButton
                  visible={visibleVideoCount}
                  total={sortedVideos.length}
                  onLoadMore={() => setVisibleVideoCount((c) => c + CAMERA_PAGE_SIZE)}
                />
              )}
            </SectionCard>
          )}

          <PhotoLightbox
            open={lightIndex >= 0}
            files={[...sortedPhotos, ...sortedVideos]}
            index={lightIndex < 0 ? 0 : lightIndex}
            clientId={clientId}
            onIndexChange={setLightIndex}
            onClose={() => setLightIndex(-1)}
            onDelete={(fileId, fileType) => {
              if (fileType === 'video') {
                deleteVideo(fileId);
              } else {
                deletePhoto(fileId);
              }
              setLightIndex(-1);
            }}
          />
        </>
      )}
      {confirmDialog}
    </div>
  );
}
