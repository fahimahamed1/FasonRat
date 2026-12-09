import { Activity, AlertTriangle, WifiOff, Gauge } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { StreamHealth } from '@/shared/types';

const QUALITY_COLOR: Record<StreamHealth['quality'], string> = {
  good: 'bg-success/90 border-success text-white',
  fair: 'bg-warning/90 border-warning text-white',
  poor: 'bg-destructive/90 border-destructive text-white',
  stale: 'bg-destructive/90 border-destructive text-white',
};

const QUALITY_LABEL: Record<StreamHealth['quality'], string> = {
  good: 'Excellent',
  fair: 'Fair',
  poor: 'Poor',
  stale: 'No signal',
};

interface StreamHealthHudProps {
  health: StreamHealth;
}

export function StreamHealthHud({ health }: StreamHealthHudProps) {
  const colorClass = QUALITY_COLOR[health.quality];
  return (
    <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap gap-1.5">
      <Badge variant="secondary" className={`px-1.5 py-0.5 text-[10px] ${colorClass}`}>
        <span className="mr-1 h-1.5 w-1.5 animate-pulse-live rounded-full bg-white" />
        LIVE
      </Badge>
      <Badge variant="secondary" className="px-1.5 py-0.5 text-[10px] tabular-nums">
        <Activity className="mr-1 h-2.5 w-2.5" />
        {health.fps} FPS
      </Badge>
      <Badge variant="secondary" className="px-1.5 py-0.5 text-[10px] tabular-nums">
        {health.bandwidthKBps} KB/s
      </Badge>
      <Badge variant="secondary" className={`px-1.5 py-0.5 text-[10px] ${colorClass}`}>
        {health.quality === 'stale' ? (
          <WifiOff className="mr-1 h-2.5 w-2.5" />
        ) : health.quality === 'poor' ? (
          <AlertTriangle className="mr-1 h-2.5 w-2.5" />
        ) : null}
        {QUALITY_LABEL[health.quality]}
      </Badge>
      {health.backpressured && (
        <Badge
          variant="secondary"
          className="border-warning bg-warning/90 px-1.5 py-0.5 text-[10px] text-white"
          data-tooltip={`Adapting: ${health.effectiveBitrateKbps ?? 0} kbps / ${health.effectiveFps ?? 0} fps`}
        >
          <Gauge className="mr-1 h-2.5 w-2.5" />
          ADAPT
        </Badge>
      )}
    </div>
  );
}
