import { useState, useEffect, useCallback, useRef } from 'react';
import { updateApi, type UpdateCheckResult } from '../api';
import { cn } from '@/shared/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog';
import { CheckCircle2, Download, RefreshCw, AlertCircle, ArrowUpCircle, ExternalLink } from 'lucide-react';
import { APP_VERSION } from '@/config/version';

const LOCAL_CACHE_KEY = 'fasonrat-update-check';
const LOCAL_CACHE_TTL = 60 * 60 * 1000;

interface CachedResult {
  result: UpdateCheckResult;
  timestamp: number;
}

function getCachedResult(): UpdateCheckResult | null {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedResult;
    if (Date.now() - parsed.timestamp > LOCAL_CACHE_TTL) return null;
    return parsed.result;
  } catch {
    return null;
  }
}

function setCachedResult(result: UpdateCheckResult): void {
  try {
    const data: CachedResult = { result, timestamp: Date.now() };
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
  } catch {}
}

interface UpdateCheckerProps {
  collapsed: boolean;
}

export function UpdateChecker({ collapsed }: UpdateCheckerProps) {
  const [result, setResult] = useState<UpdateCheckResult | null>(getCachedResult);
  const [loading, setLoading] = useState(!result);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const checkedRef = useRef(false);

  const runIdRef = useRef(0);

  const doCheck = useCallback(async (force: boolean = false) => {
    if (!force) {
      const cached = getCachedResult();
      if (cached) {
        setResult(cached);
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    setError(null);

    const runId = ++runIdRef.current;
    try {
      const res = await updateApi.check(force);
      if (runId !== runIdRef.current) return;
      if (res.data?.success && res.data.data) {
        setResult(res.data.data);
        setCachedResult(res.data.data);
      }
    } catch (err) {
      if (runId !== runIdRef.current) return;

      const msg = err instanceof Error ? err.message : 'Check failed';
      setError(msg);
    } finally {
      if (runId === runIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (checkedRef.current) return;
    checkedRef.current = true;

    const setupId = runIdRef.current;
    doCheck();
    return () => {
      if (runIdRef.current === setupId) runIdRef.current = setupId + 1;
    };
  }, [doCheck]);

  const updateAvailable = result?.updateAvailable ?? false;

  if (!updateAvailable) return null;

  if (collapsed) {
    return (
      <>
        <button
          onClick={() => setDialogOpen(true)}
          className="flex w-full flex-col items-center gap-1 rounded-md p-1 text-center transition-colors hover:bg-sidebar-accent"
          aria-label={`Update available: ${result?.latestVersion}`}
          data-tooltip={`Update available: ${result?.latestVersion}`}
          data-tooltip-pos="bottom"
        >
          <div className="relative">
            <span className="font-mono text-[10px] text-sidebar-muted-foreground">{APP_VERSION}</span>
            <span className="absolute -top-0.5 -right-2 flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
            </span>
          </div>
        </button>
        <UpdateDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          result={result}
          loading={loading}
          error={error}
          onRefresh={() => doCheck(true)}
        />
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => setDialogOpen(true)}
        className="flex w-full items-center gap-2 rounded-md bg-success/5 px-2.5 py-1.5 text-left transition-colors hover:bg-success/10"
      >
        <ArrowUpCircle className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
        <span className="text-[11px] font-medium text-sidebar-muted-foreground">Update available</span>
        {result?.latestVersion && (
          <Badge variant="success" className="ml-auto shrink-0 text-[9px] py-0 px-1.5">
            v{result.latestVersion}
          </Badge>
        )}
      </button>
      <UpdateDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        result={result}
        loading={loading}
        error={error}
        onRefresh={() => doCheck(true)}
      />
    </>
  );
}

interface UpdateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: UpdateCheckResult | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function UpdateDialog({ open, onOpenChange, result, loading, error, onRefresh }: UpdateDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="default">
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {result?.updateAvailable ? (
              <>
                <ArrowUpCircle className="h-4 w-4 text-success" /> Update Available
              </>
            ) : result ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-success" /> You're Up to Date
              </>
            ) : (
              <>
                <RefreshCw className={cn('h-4 w-4 text-primary', loading && 'animate-spin')} /> Checking for Updates...
              </>
            )}
          </DialogTitle>
          <DialogDescription>FasonRat checks for new releases on GitHub.</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-3">
          {error && (
            <div
              className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">{error}</span>
            </div>
          )}

          {result && (
            <>
              {}
              <div className="flex items-center justify-between rounded-md border border-hairline bg-inset/50 p-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Current</span>
                  <span className="font-mono text-sm font-medium tabular-nums">v{result.currentVersion}</span>
                </div>
                <ArrowUpCircle
                  className={cn('h-5 w-5', result.updateAvailable ? 'text-success' : 'text-muted-foreground/40')}
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5 text-right">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Latest</span>
                  <span
                    className={cn(
                      'font-mono text-sm font-medium tabular-nums',
                      result.updateAvailable && 'text-success',
                    )}
                  >
                    v{result.latestVersion || '?'}
                  </span>
                </div>
              </div>

              {}
              {result.releaseNotes && (
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Release Notes</span>
                  <div className="max-h-[200px] overflow-y-auto rounded-md border border-hairline bg-inset/30 p-2.5 text-xs leading-relaxed text-muted-foreground">
                    <pre className="whitespace-pre-wrap font-sans">{result.releaseNotes}</pre>
                  </div>
                </div>
              )}

              {}
              {result.publishedAt && (
                <p className="text-[11px] text-muted-foreground">
                  Published{' '}
                  {new Date(result.publishedAt).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </p>
              )}
            </>
          )}

          {!result && !error && loading && (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Checking GitHub releases...
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading} loading={loading}>
            {!loading && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            Check Again
          </Button>
          {result?.releaseUrl && (
            <a
              href={result.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-elevation-1 transition-colors hover:bg-primary/90 active:scale-95"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {result.updateAvailable ? 'Get Update' : 'View Release'}
              <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
            </a>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
