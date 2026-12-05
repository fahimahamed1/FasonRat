import { useCallback, useEffect, useState } from 'react';
import { useVisiblePolling } from '@/hooks/useVisiblePolling';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { dashboardApi, type TransportStats } from '../api';
import { formatBytes } from '@/shared/utils';
import { CheckCircle2, Radio, RefreshCw, ShieldAlert } from 'lucide-react';

interface HealthRow {
  label: string;
  value: string;
  warn?: boolean;
}

export default function TransportHealthCard() {
  const [stats, setStats] = useState<TransportStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const activeStreamCount = stats?.streams.activeList.length ?? 0;
  useEffect(() => {
    if (activeStreamCount === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeStreamCount]);

  const load = useCallback(async () => {
    try {
      const res = await dashboardApi.getTransport();
      const data = (res.data as { data?: TransportStats })?.data;
      if (data) {
        setStats(data);
        setFailed(false);
      }
    } catch {
      setFailed(true);
    }
  }, []);

  useVisiblePolling(load, 10000, [load]);

  if (failed) return null;

  const retransmitRate = stats && stats.frames.sent > 0 ? (stats.frames.retransmitted / stats.frames.sent) * 100 : 0;
  const ackRate = stats && stats.commands.sent > 0 ? (stats.commands.acked / stats.commands.sent) * 100 : 0;

  const rows: HealthRow[] = stats
    ? [
        {
          label: 'Live streams',
          value: `${stats.streams.active} active${stats.streams.staleStreamFrames > 0 ? ` · ${stats.streams.staleStreamFrames} stale` : ''}`,
          warn: stats.streams.staleStreamFrames > 0,
        },
        {
          label: 'Retransmits',
          value: `${retransmitRate.toFixed(1)}% (${stats.frames.retransmitted} frames)`,
          warn: retransmitRate > 5,
        },
        {
          label: 'Integrity',
          value: `${stats.frames.corrupt} corrupt / ${stats.frames.duplicates} dup`,
          warn: stats.frames.corrupt > 0,
        },
        {
          label: 'Receipts',
          value: `${ackRate.toFixed(0)}% acked (${stats.commands.acked}/${stats.commands.sent})`,
          warn: ackRate < 90 && stats.commands.sent > 10,
        },
        {
          label: 'Panel replays',
          value: `${stats.panel.replays} (${stats.panel.resyncs} resyncs)`,
          warn: stats.panel.resyncs > 0,
        },
        { label: 'Volume', value: `${formatBytes(stats.bytes.received)} in / ${formatBytes(stats.bytes.sent)} out` },
      ]
    : [];

  return (
    <Card className="h-full">
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10">
              <Radio className="h-4 w-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-medium">Transport Health</p>
              <p className="text-[11px] text-muted-foreground">Frame & stream stats</p>
            </div>
          </div>
          {stats && stats.streams.active > 0 && (
            <Badge variant="live" dot>
              {stats.streams.active} active
            </Badge>
          )}
        </div>
        {!stats ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            Loading transport stats...
          </div>
        ) : (
          <div className="space-y-1 stagger">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-2 rounded-sm px-1 py-1 text-sm transition-colors hover:bg-accent/40"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  {row.warn ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                  )}
                  <span className="truncate">{row.label}</span>
                </span>
                <span className={`shrink-0 text-right font-medium tabular-nums ${row.warn ? 'text-warning' : ''}`}>
                  {row.value}
                </span>
              </div>
            ))}
            {stats.streams.activeList.length > 0 && (
              <div className="space-y-1.5 border-t border-hairline pt-2">
                {stats.streams.activeList.slice(0, 4).map((s) => {
                  const elapsedSec = Math.max(0, Math.round((now - s.startedAt) / 1000));
                  return (
                    <div key={`${s.deviceId}-${s.transferId}`} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Radio className="h-3 w-3 shrink-0 animate-pulse" />
                          <span className="truncate">
                            {s.kind} · {s.deviceId.slice(0, 8)}
                          </span>
                        </span>
                        <span className="ml-2 shrink-0 font-medium">{elapsedSec}s</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {stats.streams.staleStreamFrames > 0 && (
              <div className="flex items-center gap-1.5 border-t border-hairline pt-2 text-[11px] text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                {stats.streams.staleStreamFrames} stale stream frame{stats.streams.staleStreamFrames > 1 ? 's' : ''}{' '}
                since startup
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
