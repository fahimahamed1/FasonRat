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
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Slider } from '@/components/ui/slider';
import JMuxer from 'jmuxer';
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
  codec?: string;
  fps?: number;
  bitrateKbps?: number;
  mimeType?: string;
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
  { value: 10, label: '10 FPS' },
  { value: 15, label: '15 FPS' },
  { value: 24, label: '24 FPS' },
  { value: 30, label: '30 FPS' },
];

const STREAM_QUALITY_OPTIONS = [
  { value: 'low', label: 'Low', factor: 0.6 },
  { value: 'standard', label: 'Standard', factor: 1 },
  { value: 'high', label: 'High', factor: 1.6 },
];

function computeBitrateKbps(width: number, height: number, fps: number, factor: number): number {
  const base = Math.round((width * height * fps * 0.07) / 1000);
  return Math.max(120, Math.min(Math.round(base * factor), 6000));
}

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
  const [streamResolution, setStreamResolution] = useState('480p');
  const [streamFps, setStreamFps] = useState(15);
  const [streamQuality, setStreamQuality] = useState('standard');
  const [streaming, setStreaming] = useState(false);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [streamRotation, setStreamRotation] = useState(0);
  const [streamDims, setStreamDims] = useState<{ w: number; h: number } | null>(null);
  const [activeTransferId, setActiveTransferId] = useState<number | null>(null);
  const [mseReady, setMseReady] = useState(false);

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
  const [tab, setTab] = useState<'capture' | 'stream' | 'media'>('capture');

  const [visiblePhotoCount, setVisiblePhotoCount] = useState(CAMERA_PAGE_SIZE);
  const [visibleVideoCount, setVisibleVideoCount] = useState(CAMERA_PAGE_SIZE);

  const streamVideoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const recordingRef = useRef(false);
  const streamingRef = useRef(false);
  const capturingRef = useRef(false);
  const hasFirstFrameRef = useRef(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const zoomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jmuxerRef = useRef<JMuxer | null>(null);
  const pendingFramesRef = useRef<PendingFrame[]>([]);
  const skipUntilKeyRef = useRef(true);
  const mseReadyRef = useRef(false);
  const lastKeyReqRef = useRef(0);
  const currentGenerationRef = useRef(0);
  const streamDimsRef = useRef<{ w: number; h: number } | null>(null);
  const activeFpsRef = useRef(15);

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
  useEffect(() => {
    streamDimsRef.current = streamDims;
  }, [streamDims]);
  useEffect(() => {
    mseReadyRef.current = mseReady;
  }, [mseReady]);

  const streamHealth = useStreamHealth(streaming);
  const { reset: resetStreamHealth, registerFrame: registerStreamFrame } = streamHealth;

  const teardownPlayer = useCallback(() => {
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
    currentGenerationRef.current = 0;
  }, []);

  const initPlayer = useCallback(() => {
    if (jmuxerRef.current) return;
    const v = streamVideoRef.current;
    if (!v) return;
    if (!JMuxer.isSupported('video/mp4; codecs="avc1.42e01e"')) {
      setFatalError('H.264 MSE not supported in this browser');
      return;
    }
    skipUntilKeyRef.current = true;
    jmuxerRef.current = new JMuxer({
      node: v,
      mode: 'video',
      flushingTime: 0,
      clearBuffer: true,
      fps: activeFpsRef.current,
      onReady: () => {
        mseReadyRef.current = true;
        setMseReady(true);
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
        if (!sawKey) requestKeyframeRef.current();
      },
      onError: () => {
        skipUntilKeyRef.current = true;
        requestKeyframeRef.current();
      },
    });
  }, []);

  const requestKeyframe = useCallback(() => {
    if (!streamingRef.current) return;
    const now = Date.now();
    if (now - lastKeyReqRef.current < 800) return;
    lastKeyReqRef.current = now;
    sendRef.current?.('camera', 'request_keyframe').catch(() => {});
  }, []);

  const sendRef = useRef<((type: string, action: string, data?: Record<string, unknown>) => Promise<string>) | null>(null);

  const requestKeyframeRef = useRef(requestKeyframe);
  useEffect(() => {
    requestKeyframeRef.current = requestKeyframe;
  }, [requestKeyframe]);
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
      'request_keyframe',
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

  sendRef.current = send;

  useEffect(() => {
    const unsub = onTypedEvent('client:camera', (cid: string, p: CameraPayload) => {
      if (cid !== clientId) return;
      if (p.action === 'stream_start' || p.action === 'switch_camera') {
        setStreaming(true);
        setSwitching(false);
        setHasFirstFrame(false);
        hasFirstFrameRef.current = false;
        teardownPlayer();
        initPlayer();
        if (typeof p.rotation === 'number') setStreamRotation(p.rotation);
        if (typeof p.cameraId === 'number') setStreamCamId(p.cameraId);
        if (typeof p.transferId === 'number') setActiveTransferId(p.transferId);
        if (typeof p.width === 'number' && typeof p.height === 'number') {
          setStreamDims({ w: p.width, h: p.height });
        }
        if (typeof p.fps === 'number' && p.fps > 0) {
          activeFpsRef.current = p.fps;
          setStreamFps(p.fps);
        }
        if (typeof p.bitrateKbps === 'number') {
          const res = STREAM_RESOLUTIONS.find(
            (r) => p.width === r.width && p.height === r.height,
          );
          const matchedQuality = STREAM_QUALITY_OPTIONS.find((q) => {
            if (!res || typeof p.fps !== 'number' || p.fps <= 0) return false;
            return computeBitrateKbps(res.width, res.height, p.fps!, q.factor) === p.bitrateKbps;
          });
          if (matchedQuality) setStreamQuality(matchedQuality.value);
        }
        if (typeof p.torch === 'boolean') setTorch(p.torch);
        if (typeof p.zoom === 'number') setZoom(p.zoom);
        setFatalError(null);
      } else if (p.action === 'stream_stop') {
        setStreaming(false);
        setActiveTransferId(null);
        setStreamDims(null);
        setMseReady(false);
        teardownPlayer();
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
  }, [clientId, initPlayer, teardownPlayer]);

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
        setStreamDims(null);
        setMseReady(false);
        teardownPlayer();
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
  }, [clientId, teardownPlayer]);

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
    setStreamDims(null);
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    resetStreamHealth();
    teardownPlayer();
    const res = STREAM_RESOLUTIONS.find((r) => r.value === streamResolution)!;
    const quality = STREAM_QUALITY_OPTIONS.find((q) => q.value === streamQuality) ?? STREAM_QUALITY_OPTIONS[1];
    const fps = streamFps;
    const bitrateKbps = computeBitrateKbps(res.width, res.height, fps, quality.factor);
    activeFpsRef.current = fps;
    try {
      await send('camera', 'stream_start', {
        camera: streamCamId,
        width: res.width,
        height: res.height,
        fps,
        bitrateKbps,
      });
    } catch {
      setFatalError('Stream failed');
    }
  }, [send, streamCamId, streamResolution, streamFps, streamQuality, resetStreamHealth, teardownPlayer]);

  const stopStream = useCallback(async () => {
    try {
      await send('camera', 'stream_stop');
    } catch {}
    setStreaming(false);
    setActiveTransferId(null);
    setTorch(false);
    setStreamDims(null);
    setMseReady(false);
    teardownPlayer();
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    resetStreamHealth();
  }, [send, resetStreamHealth, teardownPlayer]);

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
    const quality = STREAM_QUALITY_OPTIONS.find((q) => q.value === streamQuality) ?? STREAM_QUALITY_OPTIONS[1];
    const fps = streamFps;
    const bitrateKbps = computeBitrateKbps(res.width, res.height, fps, quality.factor);
    setSwitching(true);

    try {
      await send('camera', 'switch_camera', {
        camera: other,
        width: res.width,
        height: res.height,
        fps,
        bitrateKbps,
      });
    } catch (err: unknown) {
      setSwitching(false);
      setFatalError(err instanceof Error ? err.message : 'Failed to switch camera');
    }
  }, [send, streamCamId, streamResolution, streamFps, streamQuality]);

  const takeSnapshot = useCallback(async () => {
    if (!streamingRef.current || !hasFirstFrameRef.current) return;
    const v = streamVideoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    const rot = ((rotationRef.current % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const w = swap ? v.videoHeight : v.videoWidth;
    const h = swap ? v.videoWidth : v.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (mirrorRef.current) ctx.scale(-1, 1);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
    ctx.restore();
    const quality = (STREAM_QUALITY_OPTIONS.find((q) => q.value === streamQuality)?.factor ?? 1) * 0.6 + 0.4;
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
      Math.min(0.95, Math.max(0.5, quality)),
    );
  }, [clientId, refresh, streamQuality]);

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
      (cid, _meta, binary) => {
        if (cid !== clientId) return;
        const data = new Uint8Array(binary);
        if (data.length === 0) return;

        const wireFlags = Number(_meta.flags ?? 0);
        const isKey = (wireFlags & WIRE_FLAG_KEYFRAME) !== 0;

        const frameGen = Number(_meta.generation ?? 0);
        if (frameGen > 0 && currentGenerationRef.current > 0 && frameGen !== currentGenerationRef.current) {
          currentGenerationRef.current = frameGen;
          teardownPlayer();
          initPlayer();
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
        try {
          jm.feed({ video: annexB, isKeyFrame: isKey });
        } catch {
          return;
        }
        registerStreamFrame(binary.byteLength);
        if (!hasFirstFrameRef.current) {
          hasFirstFrameRef.current = true;
          setHasFirstFrame(true);
        }
        const v = streamVideoRef.current;
        if (v && v.buffered.length > 0) {
          const end = v.buffered.end(v.buffered.length - 1);
          if (end - v.currentTime > 0.6) {
            try {
              v.currentTime = end - 0.1;
            } catch {}
          }
        }
      },
      predicate,
    );
    return unsub;
  }, [streaming, clientId, registerStreamFrame, initPlayer, teardownPlayer]);

  useEffect(() => {
    if (streaming && !jmuxerRef.current) {
      initPlayer();
    }
  }, [streaming, initPlayer]);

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
      teardownPlayer();
    };
  }, [clientId, send, teardownPlayer]);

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
    setStreamDims(null);
    setMseReady(false);
    setHasFirstFrame(false);
    hasFirstFrameRef.current = false;
    recordingRef.current = false;
    streamingRef.current = false;
    capturingRef.current = false;
    setRecordDuration(0);
    setSelectedPhotos(new Set());
    setSelectedVideos(new Set());
    teardownPlayer();

    setVisiblePhotoCount(CAMERA_PAGE_SIZE);
    setVisibleVideoCount(CAMERA_PAGE_SIZE);
  }, [clientId, teardownPlayer]);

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
  const activeTab = streaming ? 'stream' : capturing || recording ? 'capture' : tab;
  const camOptions = cameras.map((c) => ({ value: c.id, label: c.name || `Camera ${c.id}` }));
  const currentCam = cameras.find((c) => c.id === streamCamId);
  const combinedError = fatalError || (error ? error : null);
  const rotated = streamRotation === 90 || streamRotation === 270;
  const mirror = streamCamId === 1;
  const displayDims = streamDims ? (rotated ? { w: streamDims.h, h: streamDims.w } : streamDims) : null;

  const effectiveHealth: StreamHealth = streaming
    ? {
        ...streamHealth,
        backpressured: status?.backpressured,
        effectiveBitrateKbps: status?.effectiveBitrateKbps,
        effectiveFps: status?.effectiveFps,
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
          <Tabs>
            <TabsList variant="pill">
              <TabsTrigger
                variant="pill"
                active={activeTab === 'capture'}
                onClick={() => !busy && setTab('capture')}
                disabled={busy && activeTab !== 'capture'}
              >
                <CameraIcon className="h-3 w-3" /> Capture & Record
              </TabsTrigger>
              <TabsTrigger
                variant="pill"
                active={activeTab === 'stream'}
                onClick={() => !busy && setTab('stream')}
                disabled={busy && activeTab !== 'stream'}
              >
                <Radio className="h-3 w-3" /> Live Stream
              </TabsTrigger>
              <TabsTrigger
                variant="pill"
                active={activeTab === 'media'}
                onClick={() => !busy && setTab('media')}
                disabled={busy && activeTab !== 'media'}
              >
                <ImageIcon className="h-3 w-3" /> Media
              </TabsTrigger>
            </TabsList>
            <TabsContent>
              {activeTab === 'capture' && (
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
              )}
            </TabsContent>
            <TabsContent>
              {activeTab === 'stream' && (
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
                        <Field label="Quality">
                          <Select
                            value={streamQuality}
                            onChange={(e) => setStreamQuality(e.target.value)}
                            disabled={busy || !online}
                            options={STREAM_QUALITY_OPTIONS.map((q) => ({ value: q.value, label: q.label }))}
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
                        style={{
                          minHeight: '300px',
                          maxHeight: '500px',
                          aspectRatio: displayDims ? `${displayDims.w} / ${displayDims.h}` : undefined,
                        }}
                      >
                        <video
                          ref={streamVideoRef}
                          autoPlay
                          muted
                          playsInline
                          className="absolute left-1/2 top-1/2"
                          style={{
                            display: hasFirstFrame ? 'block' : 'none',
                            width: rotated ? displayDims?.h : displayDims?.w,
                            height: rotated ? displayDims?.w : displayDims?.h,
                            maxWidth: '100%',
                            maxHeight: '100%',
                            transform: `translate(-50%, -50%)${mirror ? ' scaleX(-1)' : ''} rotate(${streamRotation}deg)`,
                            objectFit: 'contain',
                          }}
                        />
                        {!hasFirstFrame && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="flex flex-col items-center gap-2 text-white/60">
                              <div className="h-8 w-8 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                              <p className="text-xs">
                                {mseReady ? 'Waiting for first frame...' : 'Preparing H.264 decoder...'}
                              </p>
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
              )}
            </TabsContent>
            <TabsContent>
              {activeTab === 'media' && (
                <div className="space-y-5">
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
                  {photosTotal === 0 && videosTotal === 0 && (
                    <EmptyState
                      icon={ImageIcon}
                      title="No media captured"
                      description="Captured photos and videos will appear here"
                    />
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>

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
