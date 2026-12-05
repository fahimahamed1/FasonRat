import { Loader2, Upload, CheckCircle2 } from 'lucide-react';
import type { TransferProgress } from '@/shared/types';

export function UploadProgressBar({ progress }: { progress: TransferProgress | null }) {
  if (!progress || progress.progress < 0) return null;
  const pct = Math.max(0, Math.min(100, progress.progress));
  const isComplete = pct >= 100;
  return (
    <div className="flex animate-in-fast items-center gap-3 rounded-lg border border-hairline bg-card/80 p-2.5 backdrop-blur-md shadow-elevation-2">
      {isComplete ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
      ) : (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
      )}
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between">
          <p className="flex items-center gap-1.5 truncate text-[11px] font-medium">
            <Upload className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{isComplete ? 'Saving...' : progress.name || 'Uploading'}</span>
          </p>
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{pct.toFixed(0)}%</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ease-out ${
              isComplete ? 'bg-gradient-to-r from-success to-success/60' : 'bg-gradient-to-r from-primary to-primary/60'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
