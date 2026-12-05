import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, CheckCircle2, XCircle, Download, RefreshCw, Package, Plus } from 'lucide-react';
import { cn } from '@/shared/utils';
import { BUILD_STEPS, STEP_LABELS, type BuildProgress, type BuildStep } from '../types';

interface BuildProgressCardProps {
  building: boolean;
  progress: BuildProgress | null;
  downloadInProgress: boolean;
  onDownload: () => void;
  onReset: () => void;
}

function getPercent(progress: BuildProgress | null): number {
  if (!progress) return 0;
  if (progress.complete) return 100;
  const idx = BUILD_STEPS.indexOf(progress.step as BuildStep);
  if (idx < 0) return 0;
  return Math.round(((idx + 0.5) / BUILD_STEPS.length) * 100);
}

export function BuildProgressCard({
  building,
  progress,
  downloadInProgress,
  onDownload,
  onReset,
}: BuildProgressCardProps) {
  const hasBuild = building || !!progress;
  const isComplete = !!progress?.complete && !progress.error;
  const isFailed = !!progress?.complete && !!progress.error;
  const percent = getPercent(progress);
  const stepLabel = progress?.step ? STEP_LABELS[progress.step as BuildStep] || progress.step : null;

  if (!hasBuild) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <div className="relative h-12 w-12" aria-hidden="true">
            <div className="absolute inset-0 rounded-full bg-primary/15 blur-xl animate-pulse-soft" />
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-card shadow-elevation-1">
              <Package className="h-6 w-6 text-muted-foreground/60" />
            </div>
          </div>
          <div>
            <p className="text-sm font-medium">No build yet</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Fill the form and hit Build</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card aria-busy={building || undefined} className={cn(building && 'ring-1 ring-primary/20 shadow-glow')}>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {building ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            ) : isComplete ? (
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
            ) : isFailed ? (
              <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
            ) : (
              <Package className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            )}
            <span className="text-sm font-medium">
              {building ? stepLabel || 'Building' : isComplete ? 'Ready' : isFailed ? 'Failed' : 'Idle'}
            </span>
          </div>
          {(building || isComplete) && (
            <Badge variant={isComplete ? 'success' : 'secondary'} className="font-mono text-xs tabular-nums">
              {percent}%
            </Badge>
          )}
        </div>

        {(building || isComplete) && (
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Build progress"
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-500 ease-out',
                isComplete
                  ? 'bg-gradient-to-r from-success to-success/60'
                  : 'bg-gradient-to-r from-primary to-primary/60',
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
        )}

        {building && (progress?.message || stepLabel) && (
          <p className="truncate text-xs text-muted-foreground" aria-live="polite">
            {stepLabel ? <span className="font-medium text-foreground/80">{stepLabel}:</span> : null}{' '}
            {progress?.message}
          </p>
        )}

        {isFailed && (
          <p
            className="break-all rounded-md bg-destructive/5 p-2 text-xs text-destructive/90 animate-in-fast"
            role="alert"
            aria-live="assertive"
          >
            {progress?.error}
          </p>
        )}

        {isComplete && (
          <div className="flex gap-2 animate-in-fast">
            <Button onClick={onDownload} disabled={downloadInProgress} loading={downloadInProgress} className="flex-1">
              {!downloadInProgress && <Download className="h-4 w-4" aria-hidden="true" />}
              {downloadInProgress ? 'Preparing...' : 'Download APK'}
            </Button>
            <Button onClick={onReset} variant="outline" aria-label="Build another APK" data-tooltip="Build another">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {isFailed && (
          <Button onClick={onReset} variant="outline" className="w-full">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Reset
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
