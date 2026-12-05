import { useState, useCallback, useRef, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onBinaryEvent, onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, ClientFile } from '@/shared/types';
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
import { Select } from '@/components/ui/select';
import { Field } from '@/components/ui/field';
import { toast } from '@/components/ui/toast-store';
import { Mic, Square, Radio, Download, RefreshCw } from 'lucide-react';
import { downloadAuthFile, AuthAudio } from '@/components/AuthMedia';
import { formatBytes, formatDuration, timeAgo } from '@/shared/utils';

interface MicState {
  recordings: ClientFile[];
  status: string | null;
}
interface MicPayload {
  action: string;
  transferId?: number;
  fileId?: number;
  name?: string;
  size?: number;
  sha256?: string;
  status?: string;
  duration?: number;
  sampleRate?: number;
  channels?: number;
  encoding?: string;
  error?: string;
  mimeType?: string;
  recording?: boolean;
  streaming?: boolean;
  originalAction?: string;
  ok?: boolean;
  deduped?: boolean;
}

const RECORD_BITRATE_OPTIONS = [
  { value: 64000, label: '64 kbps (voice)' },
  { value: 96000, label: '96 kbps' },
  { value: 128000, label: '128 kbps (high)' },
];

const STREAM_SAMPLE_RATE_OPTIONS = [
  { value: 8000, label: '8 kHz (low data)' },
  { value: 16000, label: '16 kHz (voice)' },
  { value: 22050, label: '22 kHz (high)' },
];

const WAVEFORM_BARS = 14;

export default function MicPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();

  const [recording, setRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [recordSeconds, setRecordSeconds] = useState(10);
  const [recordBitrate, setRecordBitrate] = useState(128000);

  const [streaming, setStreaming] = useState(false);
  const [streamSampleRate, setStreamSampleRate] = useState(8000);
  const [streamChunks, setStreamChunks] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(new Array(WAVEFORM_BARS).fill(10));
  const waveformLevelsRef = useRef<number[]>(new Array(WAVEFORM_BARS).fill(10));

  const [micError, setMicError] = useState<string | null>(null);
  const [tab, setTab] = useState<'record' | 'stream'>('record');
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef(false);
  const streamingRef = useRef(false);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);
  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary } = useDeviceData<
    MicState,
    MicPayload
  >({
    clientId,
    page: 'mic',
    eventName: 'client:mic',
    extractSnapshot: (d) => ({
      recordings: Array.isArray(d.list) ? d.list : [],
      status: (d.status && typeof d.status === 'object' ? (d.status as { status?: string }).status : null) ?? null,
    }),
    initialValue: { recordings: [], status: null },
    skipRefreshOnActions: new Set(['start', 'stop', 'stream_start', 'stream_stop', 'status', 'stream_error', 'error']),
    reducer: (s, p) => {
      if (p.action === 'stop' && p.name) {
        const id = p.fileId ?? -Date.now();
        const newFile: ClientFile = {
          id,
          originalName: p.name,
          mimeType: p.mimeType ?? 'audio/mp4',
          fileSize: p.size ?? 0,
          createdAt: new Date().toISOString(),
          fileType: 'recording',
        };
        return { ...s, recordings: [newFile, ...s.recordings], status: null };
      }
      if (p.action === 'start') return { ...s, status: 'recording' };
      if (p.action === 'stream_start') return { ...s, status: 'streaming' };
      if (p.action === 'stream_stop') return { ...s, status: null };
      if (p.action === 'stream_error') return { ...s, status: null };
      if (p.action === 'error') return { ...s, status: null };
      return s;
    },
  });

  useEffect(() => {
    const unsub = onTypedEvent('client:mic', (cid: string, p: MicPayload) => {
      if (cid !== clientId) return;
      if (p.action === 'stream_error' && p.error) {
        setStreaming(false);
        setMicError(p.error);
        toast.error('Mic stream error', p.error);
        const empty = new Array(WAVEFORM_BARS).fill(10);
        waveformLevelsRef.current = empty;
        setWaveformLevels(empty);
      } else if (p.action === 'error' && p.error) {
        const ctx = p.originalAction ? ` (${p.originalAction})` : '';
        toast.error('Mic error', `${p.error}${ctx}`);
        if (p.originalAction === 'stream_start' || p.originalAction === 'stream_stop') {
          setStreaming(false);
          const empty = new Array(WAVEFORM_BARS).fill(10);
          waveformLevelsRef.current = empty;
          setWaveformLevels(empty);
        } else {
          setRecording(false);
        }
        setMicError(p.error);
      } else if (p.action === 'stop') {
        setRecording(false);
        if (p.name) setTimeout(() => refresh(), 100);
      } else if (p.action === 'stream_stop') {
        setStreaming(false);
      } else if (p.action === 'stream_start' && p.sampleRate) {
        setStreamSampleRate(p.sampleRate);
        toast.success('Stream started', `${p.sampleRate / 1000} kHz sample rate`);
      } else if (p.action === 'status') {
        setRecording(p.recording === true);
        setStreaming(p.streaming === true);
      }
    });
    return unsub;
  }, [clientId, refresh]);

  useEffect(() => {
    if (online) send('mic', 'status').catch(() => {});
  }, [online, send]);

  useEffect(() => {
    const unsub = onTypedEvent('client:disconnect', (cid: string) => {
      if (cid !== clientId) return;
      setRecording(false);
      setStreaming(false);
      setStreamChunks(0);
      const empty = new Array(WAVEFORM_BARS).fill(10);
      waveformLevelsRef.current = empty;
      setWaveformLevels(empty);
      setMicError('Device disconnected');
    });
    return unsub;
  }, [clientId]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        send('mic', 'status').catch(() => {});
        refresh();
      },
      clientId,
    );
    return unsub;
  }, [clientId, send, refresh]);

  useRefreshShortcut(refresh);

  useEffect(() => {
    if (recording) {
      setRecordDuration(0);
      recordTimerRef.current = setInterval(() => setRecordDuration((d) => d + 1), 1000);
    } else {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setRecordDuration(0);
    }
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, [recording]);

  const { recordings } = data;

  useAutoFetch({
    hasData: recordings.length > 0,
    commandStatus,
    fetchFn: async () => {
      if (online) await send('mic', 'status').catch(() => {});
    },
  });

  const startRecord = useCallback(async () => {
    setMicError(null);
    setRecording(true);
    try {
      await send('mic', 'start', { seconds: recordSeconds, bitrate: recordBitrate });
    } catch {
      setMicError('Record failed.');
      setRecording(false);
    }
  }, [send, recordSeconds, recordBitrate]);

  const stopRecord = useCallback(async () => {
    try {
      await send('mic', 'stop');
    } catch {}
    setRecording(false);
  }, [send]);

  const startStream = useCallback(async () => {
    setMicError(null);
    setStreaming(true);
    setStreamChunks(0);
    nextStartTimeRef.current = 0;

    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioContextRef.current = new AudioCtx();
        if (audioContextRef.current.state === 'suspended') {
          audioContextRef.current.resume().catch(() => {});
        }
      }
    } catch {}
    try {
      await send('mic', 'stream_start', { sampleRate: streamSampleRate });
    } catch {
      setMicError('Stream failed.');
      setStreaming(false);
      if (audioContextRef.current) {
        try {
          audioContextRef.current.close();
        } catch {}
        audioContextRef.current = null;
      }
    }
  }, [send, streamSampleRate]);

  const stopStream = useCallback(async () => {
    try {
      await send('mic', 'stream_stop');
    } catch {}
    setStreaming(false);
    setStreamChunks(0);
    nextStartTimeRef.current = 0;
    const empty = new Array(WAVEFORM_BARS).fill(10);
    waveformLevelsRef.current = empty;
    setWaveformLevels(empty);
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }
  }, [send]);

  useEffect(() => {
    if (!streaming) return;
    let levelUpdateTimer: ReturnType<typeof setInterval> | null = null;
    let chunkCount = 0;
    const unsub = onBinaryEvent('client:mic_stream', (cid, _meta, binary) => {
      if (cid !== clientId) return;
      if (binary.byteLength < 2 || binary.byteLength % 2 !== 0) return;
      const audioCtx = audioContextRef.current;

      if (!audioCtx) {
        chunkCount++;
        return;
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
        nextStartTimeRef.current = 0;
        return;
      }
      if (nextStartTimeRef.current && nextStartTimeRef.current - audioCtx.currentTime > 0.5) {
        nextStartTimeRef.current = 0;
      }
      const int16 = new Int16Array(binary);
      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
      const buffer = audioCtx.createBuffer(1, float32.length, streamSampleRate);
      buffer.getChannelData(0).set(float32);
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      const startTime = Math.max(audioCtx.currentTime, nextStartTimeRef.current);
      source.start(startTime);
      nextStartTimeRef.current = startTime + buffer.duration;
      chunkCount++;

      const segmentSize = Math.floor(float32.length / WAVEFORM_BARS);
      if (segmentSize > 0) {
        const newLevels: number[] = [];
        for (let i = 0; i < WAVEFORM_BARS; i++) {
          let sumSq = 0;
          const start = i * segmentSize;
          const end = Math.min(start + segmentSize, float32.length);
          for (let j = start; j < end; j++) sumSq += float32[j] * float32[j];
          const rms = Math.sqrt(sumSq / Math.max(1, end - start));
          newLevels.push(Math.min(100, Math.max(8, rms * 141)));
        }
        const current = waveformLevelsRef.current;

        const keep = current.slice(0, Math.max(0, current.length - newLevels.length));
        const merged = [...keep, ...newLevels];
        waveformLevelsRef.current = merged;
      }
    });
    levelUpdateTimer = setInterval(() => {
      setStreamChunks(chunkCount);
      setWaveformLevels([...waveformLevelsRef.current]);
    }, 100);
    return () => {
      unsub();
      if (levelUpdateTimer) clearInterval(levelUpdateTimer);
    };
  }, [streaming, clientId, streamSampleRate]);

  useEffect(() => {
    setRecording(false);
    setStreaming(false);
    setMicError(null);
    setStreamChunks(0);
    nextStartTimeRef.current = 0;
    recordingRef.current = false;
    streamingRef.current = false;
    const empty = new Array(WAVEFORM_BARS).fill(10);
    waveformLevelsRef.current = empty;
    setWaveformLevels(empty);
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }
  }, [clientId]);

  useEffect(() => {
    return () => {
      if (recordingRef.current && clientId) send('mic', 'stop').catch(() => {});
      if (streamingRef.current && clientId) send('mic', 'stream_stop').catch(() => {});
      if (audioContextRef.current) {
        audioContextRef.current.close();
        audioContextRef.current = null;
      }
    };
  }, [clientId, send]);

  const busy = recording || streaming;
  const activeTab = streaming ? 'stream' : recording ? 'record' : tab;

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Microphone"
        subtitle={`${recordings.length} recordings${lastUpdated ? ` · Updated ${timeAgo(lastUpdated)}` : ''}`}
        badge={
          recording
            ? { label: 'Recording', variant: 'destructive', dot: true }
            : streaming
              ? { label: 'Live', variant: 'live', dot: true }
              : undefined
        }
        actions={[{ label: 'Refresh', icon: RefreshCw, onClick: refresh, disabled: loading, variant: 'outline' }]}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {(error || micError) && <ErrorAlert message={micError || error!} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={3} />
      ) : (
        <>
          <Tabs>
            <TabsList variant="pill">
              <TabsTrigger
                variant="pill"
                active={activeTab === 'record'}
                onClick={() => !busy && setTab('record')}
                disabled={busy && activeTab !== 'record'}
              >
                <Mic className="h-3 w-3" /> Record
              </TabsTrigger>
              <TabsTrigger
                variant="pill"
                active={activeTab === 'stream'}
                onClick={() => !busy && setTab('stream')}
                disabled={busy && activeTab !== 'stream'}
              >
                <Radio className="h-3 w-3" /> Live Stream
              </TabsTrigger>
            </TabsList>
            <TabsContent>
              {activeTab === 'record' && (
                <SectionCard title="Record" icon={Mic}>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="Duration" hint={`${recordSeconds}s`}>
                        <div className="rounded-md border border-hairline bg-inset px-3 py-2">
                          <Slider
                            min={5}
                            max={300}
                            value={recordSeconds}
                            onValueChange={(v) => setRecordSeconds(v)}
                            disabled={busy || !online}
                          />
                          <div className="mt-2 flex justify-between text-[11px] text-muted-foreground tabular-nums">
                            <span>5s</span>
                            <span className="font-medium text-foreground">{recordSeconds}s</span>
                            <span>300s</span>
                          </div>
                        </div>
                      </Field>
                      <Field label="Bitrate">
                        <Select
                          value={recordBitrate}
                          onChange={(e) => setRecordBitrate(Number(e.target.value))}
                          disabled={busy || !online}
                          options={RECORD_BITRATE_OPTIONS}
                          className="h-9"
                        />
                      </Field>
                    </div>
                    <div className="flex items-center gap-2 rounded-md border border-hairline bg-inset px-3 py-2">
                      {recording ? (
                        <Badge variant="destructive" dot>
                          REC · {formatDuration(recordDuration)}
                        </Badge>
                      ) : (
                        <Badge variant="idle">Idle</Badge>
                      )}
                      <span className="ml-auto text-[10px] text-muted-foreground">
                        PCM {recordBitrate >= 128000 ? 'high' : recordBitrate >= 96000 ? 'standard' : 'voice'} quality
                      </span>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {recording ? (
                        <Button onClick={stopRecord} variant="destructive" size="sm" loading={busy}>
                          <Square className="h-3.5 w-3.5 fill-current" /> Stop · {formatDuration(recordDuration)}
                        </Button>
                      ) : (
                        <Button onClick={startRecord} disabled={busy || !online} size="sm">
                          <Mic className="h-3.5 w-3.5" /> Record {recordSeconds}s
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
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="Sample Rate">
                          <Select
                            value={streamSampleRate}
                            onChange={(e) => setStreamSampleRate(Number(e.target.value))}
                            disabled={busy || !online}
                            options={STREAM_SAMPLE_RATE_OPTIONS}
                            className="h-9"
                          />
                        </Field>
                        <Field label="Bandwidth">
                          <div className="flex h-9 items-center rounded-md border border-hairline bg-inset px-3 text-xs text-muted-foreground tabular-nums">
                            ~{Math.round(((streamSampleRate * 2) / 1024) * 10) / 10} KB/s
                          </div>
                        </Field>
                      </div>
                      <Field label="Format">
                        <div className="flex h-9 items-center rounded-md border border-hairline bg-inset px-3 text-xs text-muted-foreground">
                          PCM 16-bit mono
                        </div>
                      </Field>
                      <Button onClick={startStream} disabled={busy || !online} size="sm">
                        <Radio className="h-3.5 w-3.5" /> Start Stream
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div
                        className="relative overflow-hidden rounded-lg border border-live/40 bg-inset p-6 flex items-center justify-center animate-in-fast"
                        style={{ minHeight: '140px' }}
                      >
                        <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
                          <Badge variant="live" dot>
                            LIVE
                          </Badge>
                          <Badge variant="secondary">{streamSampleRate / 1000} kHz</Badge>
                          <Badge variant="secondary" className="tabular-nums">
                            {streamChunks} chunks
                          </Badge>
                        </div>
                        <div className="flex items-end gap-1 h-20" aria-hidden="true">
                          {waveformLevels.map((level, i) => (
                            <div
                              key={i}
                              className="w-1.5 rounded-full bg-gradient-to-t from-live/60 to-live transition-[height] duration-100 ease-out"
                              style={{ height: `${level}%` }}
                            />
                          ))}
                        </div>
                        <div className="absolute bottom-2 right-2 text-[10px] text-muted-foreground font-mono">
                          streaming...
                        </div>
                      </div>
                      <Button onClick={stopStream} variant="destructive" size="sm">
                        <Square className="h-3.5 w-3.5 fill-current" /> Stop Stream
                      </Button>
                    </div>
                  )}
                </SectionCard>
              )}
            </TabsContent>
          </Tabs>

          {recordings.length === 0 ? (
            <EmptyState icon={Mic} title="No recordings" description="Record audio from the device microphone" />
          ) : (
            <SectionCard title={`Recordings (${recordings.length})`} icon={Mic}>
              <div className="space-y-2">
                {recordings.map((rec) => (
                  <div
                    key={rec.id}
                    className="group flex items-center gap-3 rounded-md border border-hairline bg-card p-2.5 transition-all duration-150 hover:border-primary/30 hover:shadow-elevation-1"
                  >
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10">
                      <div className="absolute inset-0 rounded-md bg-primary/15 blur-md" aria-hidden="true" />
                      <Mic className="relative h-3.5 w-3.5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{rec.originalName}</p>
                      <p className="text-[10px] text-muted-foreground tabular-nums">{formatBytes(rec.fileSize)}</p>
                    </div>
                    <AuthAudio
                      src={`/api/files/recordings/${clientId}/${rec.id}`}
                      className="h-8 max-w-[180px] sm:max-w-none flex-1"
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0"
                      onClick={() => downloadAuthFile(`/api/files/recordings/${clientId}/${rec.id}`, rec.originalName)}
                      data-tooltip="Download"
                      aria-label={`Download ${rec.originalName}`}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
