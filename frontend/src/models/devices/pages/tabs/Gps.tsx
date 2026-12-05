import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, GpsLocation } from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import {
  DevicePageHeader,
  ErrorAlert,
  SectionCard,
  StatusBadge,
  LoadingSkeleton,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast-store';
import {
  MapPin,
  Play,
  Square,
  ExternalLink,
  Navigation,
  ChevronLeft,
  ChevronRight,
  X,
  AlertTriangle,
  Map as MapIcon,
  Satellite,
  Route,
  Gauge,
  MapPinIcon,
} from 'lucide-react';
import { clientsApi } from '@/models/devices/api';
import { MapContainer, TileLayer, Marker, Popup, Circle, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import {
  cn,
  timeAgo,
  totalDistance,
  formatDistance,
  detectTrips,
  exportGPX,
  exportKML,
  reverseGeocode,
  clearGeocodeCache,
} from '@/shared/utils';

const defaultIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});
L.Marker.prototype.options.icon = defaultIcon;

function MapRecenter({
  lat,
  lng,
  follow,
  onManualPan,
}: {
  lat: number;
  lng: number;
  follow: boolean;
  onManualPan?: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (follow) map.setView([lat, lng], 16, { animate: true });
  }, [lat, lng, map, follow]);

  useEffect(() => {
    if (!follow) return;
    const handler = () => onManualPan?.();
    map.on('dragstart', handler);
    return () => {
      map.off('dragstart', handler);
    };
  }, [map, follow, onManualPan]);
  return null;
}

function formatTime(time: string | number | undefined): string {
  if (!time) return '-';
  try {
    const d = new Date(time);
    if (isNaN(d.getTime())) return String(time);
    return d.toLocaleString();
  } catch {
    return String(time);
  }
}

interface GpsPayload {
  action: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  speed?: number;
  provider?: string;
  time?: string;
  altitude?: number;
  bearing?: number;
  isMock?: boolean;
  streaming?: boolean;
  intervalMs?: number;
  error?: string;

  originalAction?: string;
  ok?: boolean;
}

interface GpsState {
  locations: GpsLocation[];
  interval: number;
}

export default function GpsPage() {
  const { client, clientId, online } = useOutletContext<DeviceOutletContext>();
  const [gpsInterval, setGpsInterval] = useState(client?.gpsInterval ?? 0);
  const [customInterval, setCustomInterval] = useState('30');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamInterval, setStreamInterval] = useState('5');
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [follow, setFollow] = useState(true);
  const [mapStyle, setMapStyle] = useState<'street' | 'satellite'>('street');
  const [address, setAddress] = useState<string>('');
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    clearGeocodeCache();
    setAddress('');
  }, [clientId]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary, clearData } = useDeviceData<
    GpsState,
    GpsPayload
  >({
    clientId,
    page: 'gps',
    eventName: 'client:location',
    extractSnapshot: (d) => ({
      locations: (Array.isArray(d.list) ? d.list : []).filter(
        (loc: GpsLocation) =>
          typeof loc.latitude === 'number' &&
          typeof loc.longitude === 'number' &&
          loc.latitude !== 0 &&
          loc.longitude !== 0,
      ),
      interval: typeof d.interval === 'number' ? d.interval : 0,
    }),
    initialValue: { locations: [], interval: 0 },
    skipRefreshOnActions: new Set(['fix', 'get', 'stream', 'status', 'stream_start', 'stream_stop', 'error']),
    reducer: (s, p) => {
      if (
        (p.action === 'fix' || p.action === 'stream') &&
        typeof p.latitude === 'number' &&
        typeof p.longitude === 'number'
      ) {
        const entry: GpsLocation = {
          latitude: p.latitude,
          longitude: p.longitude,
          accuracy: p.accuracy,
          speed: p.speed,
          provider: p.provider,
          time: p.time ?? new Date().toISOString(),
          altitude: p.altitude,
          bearing: p.bearing,
          isMock: p.isMock,
        };
        const last = s.locations[s.locations.length - 1];
        if (
          last &&
          last.latitude === entry.latitude &&
          last.longitude === entry.longitude &&
          last.time === entry.time
        ) {
          return s;
        }
        return { ...s, locations: [...s.locations, entry].slice(-500) };
      }
      return s;
    },
  });

  useEffect(() => {
    const unsub = onTypedEvent('client:location', (cid: string, payload: GpsPayload) => {
      if (cid !== clientId) return;
      if (payload.action === 'error') {
        setGpsError(payload.error ?? 'GPS error');

        const ctx = payload.originalAction ? ` (${payload.originalAction})` : '';
        toast.error('GPS error', `${payload.error ?? 'GPS error'}${ctx}`);
      }
      if ((payload.action === 'fix' || payload.action === 'stream') && typeof payload.latitude === 'number')
        setGpsError(null);
      if (payload.action === 'status' && typeof payload.streaming === 'boolean') setLiveStreaming(payload.streaming);
      if (payload.action === 'stream_start') {
        if (payload.streaming === true) {
          setLiveStreaming(true);

          toast.success('Live stream started', `Fix every ${Math.round((payload.intervalMs ?? 5000) / 1000)}s`);
        } else {
          setLiveStreaming(false);
        }
      }
      if (payload.action === 'stream_stop' && payload.streaming === false) {
        setLiveStreaming(false);

        toast.info('Live stream stopped');
      }
    });
    return unsub;
  }, [clientId]);

  useEffect(() => {
    if (!online) return;
    send('location', 'status').catch(() => {});
  }, [online, send]);

  useEffect(() => {
    if (!online) {
      setLiveStreaming(false);
    }
  }, [online]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        send('location', 'status').catch(() => {});
        refresh();
      },
      clientId,
    );
    return unsub;
  }, [clientId, send, refresh]);

  const locations = data.locations;
  const serverInterval = data.interval;

  const distanceTraveled = useMemo(() => totalDistance(locations), [locations]);
  const trips = useMemo(() => detectTrips(locations), [locations]);
  const dataActions = buildDataActions({
    data: locations,
    exportPrefix: 'gps',
    onClear: clearData,

    extraActions: [
      { label: 'Export GPX', icon: MapPinIcon, onClick: () => exportGPX(locations), disabled: locations.length === 0 },
      { label: 'Export KML', icon: MapPinIcon, onClick: () => exportKML(locations), disabled: locations.length === 0 },
    ],
  });

  const latest = locations.length > 0 ? locations[locations.length - 1] : null;

  const latestLat = latest?.latitude;
  const latestLng = latest?.longitude;

  const lastGeocodedRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (latestLat == null || latestLng == null) {
      setAddress('');
      return;
    }

    const last = lastGeocodedRef.current;
    if (last) {
      const drift = Math.abs(last.lat - latestLat) + Math.abs(last.lng - latestLng);
      if (drift < 0.0001) return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      if (cancelled) return;
      reverseGeocode(latestLat, latestLng).then((addr) => {
        if (!cancelled && addr) {
          setAddress(addr);
          lastGeocodedRef.current = { lat: latestLat, lng: latestLng };
        }
      });
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [latestLat, latestLng]);

  useAutoFetch({
    hasData: locations.length > 0,
    commandStatus,
    fetchFn: async () => {
      if (online) await send('location', 'get').catch(() => {});
    },
  });

  useEffect(() => {
    setGpsInterval(serverInterval);
  }, [serverInterval]);

  useRefreshShortcut(() => {
    send('location', 'get').catch(() => {});
  });

  const fetchGps = useCallback(async () => {
    setGpsError(null);
    try {
      await send('location', 'get');
    } catch {
      setGpsError('Failed to fetch location.');
    }
  }, [send]);

  const startPolling = async () => {
    const val = parseInt(customInterval, 10);
    if (isNaN(val) || val < 1 || val > 3600) {
      setGpsError('Interval must be 1-3600 seconds.');
      return;
    }
    setBusy(true);
    setGpsError(null);
    try {
      await clientsApi.setGps(clientId, val);
      setGpsInterval(val);

      toast.success('Polling started', `GPS fix every ${val}s`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start polling.';
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setGpsError(apiErr || msg);
      toast.error('Failed to start polling');
    }
    setBusy(false);
  };

  const stopPolling = async () => {
    setBusy(true);
    setGpsError(null);
    try {
      await clientsApi.setGps(clientId, 0);
      setGpsInterval(0);

      toast.info('Polling stopped');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to stop polling.';
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setGpsError(apiErr || msg);
      toast.error('Failed to stop polling');
    }
    setBusy(false);
  };

  const startLiveStream = async () => {
    const sec = parseInt(streamInterval, 10);
    if (isNaN(sec) || sec < 1 || sec > 60) {
      setGpsError('Stream interval must be 1-60 seconds.');
      return;
    }
    setBusy(true);
    setGpsError(null);
    try {
      await send('location', 'stream_start', { intervalMs: sec * 1000 });
    } catch {
      setGpsError('Failed to start live stream.');
      toast.error('Failed to start live stream');
    }
    setBusy(false);
  };

  const stopLiveStream = async () => {
    setBusy(true);
    setGpsError(null);
    try {
      await send('location', 'stream_stop');
    } catch {
      setGpsError('Failed to stop live stream.');
      toast.error('Failed to stop live stream');
    }
    setBusy(false);
  };

  const historyPath = useMemo(() => locations.map((l) => [l.latitude, l.longitude] as [number, number]), [locations]);
  const PAGE_SIZE = 20;
  const [historyPage, setHistoryPage] = useState(1);
  const totalHistoryPages = Math.max(1, Math.ceil(locations.length / PAGE_SIZE));
  const paginatedLocations = locations.slice((historyPage - 1) * PAGE_SIZE, historyPage * PAGE_SIZE);
  useEffect(() => {
    setHistoryPage((p) => Math.min(p, Math.max(1, Math.ceil(locations.length / PAGE_SIZE))));
  }, [locations.length]);

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="GPS Location"
        subtitle={`${locations.length} recorded locations${lastUpdated ? ` · Updated ${timeAgo(lastUpdated)}` : ''}`}
        actions={[
          {
            label: 'Fetch Location',
            icon: MapPin,
            onClick: fetchGps,
            disabled: !online || commandStatus === 'sending',
            loading: commandStatus === 'sending',
          },
        ]}
        moreActions={<DataActionsMenu actions={dataActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
        badge={liveStreaming ? { label: 'Streaming', variant: 'live', dot: true } : undefined}
      />
      {error && <ErrorAlert message={error} onRetry={refresh} />}
      {gpsError && (
        <div
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
          role="alert"
        >
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{gpsError}</span>
          <button
            onClick={() => setGpsError(null)}
            className="text-destructive/70 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 rounded px-2 py-1"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {}
      {latest?.isMock && (
        <div
          className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning animate-in-fast"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">Mock location detected, the device is reporting a spoofed GPS position.</span>
        </div>
      )}
      <SectionCard title="Polling & Live Stream" icon={Navigation}>
        <div className="space-y-3">
          {}
          {(gpsInterval > 0 || liveStreaming) && (
            <div className="rounded-md border border-primary/20 bg-primary/5 p-2 text-[11px] text-muted-foreground">
              {gpsInterval > 0
                ? 'Polling active, auto-resumes on reconnect. Live stream controls are off.'
                : 'Live stream active, does not auto-resume on reconnect. Use polling to keep tracking.'}
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground w-14 shrink-0">
              Polling
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                type="number"
                placeholder="Interval"
                value={customInterval}
                onChange={(e) => setCustomInterval(e.target.value)}
                className="w-24 h-8 text-xs tabular-nums"
                min="1"
                max="3600"
                disabled={busy}
              />
              <span className="text-xs text-muted-foreground">sec</span>
              <Button
                onClick={startPolling}
                disabled={gpsInterval > 0 || !online || busy || liveStreaming}
                size="sm"
                className="h-8"
                data-tooltip={liveStreaming ? 'Stop live stream first' : undefined}
              >
                <Play className="h-3 w-3" /> Start
              </Button>
              <Button
                onClick={stopPolling}
                variant="destructive"
                disabled={gpsInterval === 0 || !online || busy}
                size="sm"
                className="h-8"
              >
                <Square className="h-3 w-3" /> Stop
              </Button>
            </div>
            {gpsInterval > 0 && (
              <StatusBadge
                label={online ? `Polling every ${gpsInterval}s` : `Polling paused (offline)`}
                status={online ? 'success' : 'warning'}
              />
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 pt-3 border-t border-hairline">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground w-14 shrink-0 flex items-center gap-1">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  liveStreaming ? 'bg-live animate-pulse-live' : 'bg-muted-foreground/40',
                )}
              />
              Live
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                type="number"
                placeholder="Interval"
                value={streamInterval}
                onChange={(e) => setStreamInterval(e.target.value)}
                className="w-24 h-8 text-xs tabular-nums"
                min="1"
                max="60"
                disabled={busy || liveStreaming || gpsInterval > 0}
              />
              <span className="text-xs text-muted-foreground">sec</span>
              <Button
                onClick={startLiveStream}
                disabled={liveStreaming || !online || busy || gpsInterval > 0}
                size="sm"
                className="h-8"
                data-tooltip={gpsInterval > 0 ? 'Stop polling first' : undefined}
              >
                <Play className="h-3 w-3" /> Start
              </Button>
              <Button
                onClick={stopLiveStream}
                variant="destructive"
                disabled={!liveStreaming || !online || busy || gpsInterval > 0}
                size="sm"
                className="h-8"
              >
                <Square className="h-3 w-3" /> Stop
              </Button>
            </div>
            {liveStreaming && (
              <StatusBadge
                label={
                  online
                    ? gpsInterval > 0
                      ? `Polling @ ${gpsInterval}s`
                      : `Streaming @ ${streamInterval}s`
                    : 'Stream paused (offline)'
                }
                status={online ? 'success' : 'warning'}
              />
            )}
          </div>
        </div>
      </SectionCard>
      {}
      {locations.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 stagger">
          <Card variant="inset" className="p-3 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="flex items-center gap-2 text-muted-foreground text-[10px] uppercase tracking-wider font-semibold mb-1">
              <Route className="h-3 w-3" /> Distance
            </div>
            <p className="text-lg font-semibold tabular-nums">{formatDistance(distanceTraveled)}</p>
          </Card>
          <Card variant="inset" className="p-3 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="flex items-center gap-2 text-muted-foreground text-[10px] uppercase tracking-wider font-semibold mb-1">
              <Navigation className="h-3 w-3" /> Trips
            </div>
            <p className="text-lg font-semibold tabular-nums">{trips.length}</p>
          </Card>
          <Card variant="inset" className="p-3 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="flex items-center gap-2 text-muted-foreground text-[10px] uppercase tracking-wider font-semibold mb-1">
              <MapPin className="h-3 w-3" /> Fixes
            </div>
            <p className="text-lg font-semibold tabular-nums">{locations.length}</p>
          </Card>
          <Card variant="inset" className="p-3 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="flex items-center gap-2 text-muted-foreground text-[10px] uppercase tracking-wider font-semibold mb-1">
              <Gauge className="h-3 w-3" /> Avg Acc
            </div>
            <p className="text-lg font-semibold tabular-nums">
              {locations.length > 0
                ? `${Math.round(locations.reduce((s, l) => s + (l.accuracy ?? 0), 0) / locations.length)}m`
                : '-'}
            </p>
          </Card>
        </div>
      )}
      {loading && !error ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {latest && (
            <Card className="overflow-hidden">
              {}
              <div className="relative h-[400px] w-full isolate">
                <MapContainer
                  center={[latest.latitude, latest.longitude]}
                  zoom={16}
                  style={{ height: '100%', width: '100%' }}
                  ref={(m) => {
                    mapRef.current = m;
                  }}
                >
                  {}
                  {mapStyle === 'street' ? (
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution="&copy; OpenStreetMap"
                    />
                  ) : (
                    <TileLayer
                      url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                      attribution="&copy; Esri"
                    />
                  )}
                  <MapRecenter
                    lat={latest.latitude}
                    lng={latest.longitude}
                    follow={follow}
                    onManualPan={() => setFollow(false)}
                  />
                  {latest.accuracy && (
                    <Circle
                      center={[latest.latitude, latest.longitude]}
                      radius={latest.accuracy}
                      pathOptions={{ color: '#7C5CFF', fillOpacity: 0.1 }}
                    />
                  )}
                  <Marker position={[latest.latitude, latest.longitude]}>
                    <Popup>
                      <div className="text-xs">
                        <p className="font-bold font-mono">
                          {latest.latitude.toFixed(6)}, {latest.longitude.toFixed(6)}
                        </p>
                        {latest.accuracy && <p>Accuracy: {latest.accuracy}m</p>}
                        {latest.speed != null && <p>Speed: {latest.speed} m/s</p>}
                        <p>{formatTime(latest.time)}</p>
                      </div>
                    </Popup>
                  </Marker>
                  {historyPath.length > 1 && (
                    <Polyline positions={historyPath} pathOptions={{ color: '#ef4444', weight: 2, opacity: 0.6 }} />
                  )}
                </MapContainer>
                <div className="absolute top-3 right-3 z-[1000] max-w-[280px]">
                  <Card variant="glass" className="p-3 shadow-elevation-2">
                    <div className="flex items-start gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10">
                        <Navigation className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                          Latest Position
                        </p>
                        <p className="text-sm font-mono font-medium tabular-nums mt-0.5 break-all">
                          {latest.latitude.toFixed(6)}, {latest.longitude.toFixed(6)}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-muted-foreground flex-wrap">
                          <span className="tabular-nums">Acc: {latest.accuracy ? `${latest.accuracy}m` : 'N/A'}</span>
                          {latest.speed != null && <span className="tabular-nums">Spd: {latest.speed} m/s</span>}
                          {latest.isMock && (
                            <Badge variant="warning" className="text-[9px] py-0">
                              Mock
                            </Badge>
                          )}
                        </div>
                        {}
                        {address && (
                          <p className="mt-1.5 text-[10px] text-muted-foreground border-t border-hairline pt-1.5 line-clamp-2">
                            {address}
                          </p>
                        )}
                      </div>
                    </div>
                  </Card>
                </div>
                <div className="absolute bottom-3 left-3 z-[1000] flex items-center gap-2">
                  <Button
                    variant={follow ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-xs shadow-elevation-2"
                    onClick={() => setFollow((f) => !f)}
                  >
                    <Navigation className="h-3 w-3" /> {follow ? 'Following' : 'Follow'}
                  </Button>
                  {}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs shadow-elevation-2"
                    onClick={() => setMapStyle((s) => (s === 'street' ? 'satellite' : 'street'))}
                    data-tooltip={mapStyle === 'street' ? 'Switch to satellite' : 'Switch to street'}
                  >
                    {mapStyle === 'street' ? <Satellite className="h-3 w-3" /> : <MapIcon className="h-3 w-3" />}
                    {mapStyle === 'street' ? 'Sat' : 'Street'}
                  </Button>
                  <a
                    href={`https://www.google.com/maps?q=${latest.latitude},${latest.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-card px-2.5 py-1.5 text-xs font-medium shadow-elevation-1 hover:bg-accent transition-colors"
                  >
                    <ExternalLink className="h-3 w-3" /> Maps
                  </a>
                </div>
              </div>
            </Card>
          )}
          <SectionCard title={`Location History (${locations.length})`} icon={MapPin}>
            {locations.length === 0 ? (
              <div className="py-8 text-center">
                <div className="relative mb-3 inline-block">
                  <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl" />
                  <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-hairline bg-card">
                    <MapPin className="h-5 w-5 text-muted-foreground/60" />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">No GPS data yet</p>
                <p className="text-xs text-muted-foreground/50 mt-1">Hit Fetch Location to get a fix</p>
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Latitude</TableHead>
                        <TableHead className="text-xs">Longitude</TableHead>
                        <TableHead className="text-xs">Accuracy</TableHead>
                        <TableHead className="text-xs">Speed</TableHead>
                        <TableHead className="text-xs">Provider</TableHead>
                        <TableHead className="text-xs">Time</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedLocations.map((loc, i) => (
                        <TableRow key={`gps-${i}`}>
                          <TableCell className="font-mono text-xs tabular-nums">{loc.latitude.toFixed(6)}</TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">{loc.longitude.toFixed(6)}</TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {loc.accuracy ? `${loc.accuracy}m` : '-'}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {loc.speed != null ? `${loc.speed} m/s` : '-'}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              {loc.provider || '-'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {formatTime(loc.time)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="md:hidden space-y-2">
                  {paginatedLocations.map((loc, i) => (
                    <Card key={`gps-m-${i}`} variant="inset" className="p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-medium tabular-nums">
                            {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)}
                          </div>
                          <div className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="tabular-nums">Acc: {loc.accuracy ? `${loc.accuracy}m` : '-'}</span>
                            <span className="tabular-nums">Spd: {loc.speed != null ? `${loc.speed} m/s` : '-'}</span>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[9px] shrink-0">
                          {loc.provider || '-'}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-1">{formatTime(loc.time)}</div>
                    </Card>
                  ))}
                </div>
                {totalHistoryPages > 1 && (
                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-hairline">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Page {historyPage} of {totalHistoryPages} ({locations.length} total)
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={historyPage <= 1}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                        disabled={historyPage >= totalHistoryPages}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
