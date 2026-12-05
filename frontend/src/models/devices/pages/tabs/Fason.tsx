import { useState, useCallback, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext } from '@/shared/types';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { DevicePageHeader, ErrorAlert, LoadingSkeleton } from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast-store';
import { RefreshCw, EyeOff, Eye, FileJson, Trash2, Phone, AlertTriangle, Clock } from 'lucide-react';
import { cn, timeAgo } from '@/shared/utils';

interface VisState {
  hidden: boolean;
}
interface VisPayload {
  action: string;
  hidden?: boolean;
  status?: string;
  state?: number;
  error?: string;
  originalAction?: string;
}

const INITIAL: VisState = { hidden: false };

export default function FasonPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [modal, setModal] = useState<'none' | 'hide'>('none');

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary, clearData } = useDeviceData<
    VisState,
    VisPayload
  >({
    clientId,
    page: 'fason',
    eventName: 'client:visibility',
    extractSnapshot: (d) => ({
      hidden: !!d.hidden,
    }),
    initialValue: INITIAL,
    skipRefreshOnActions: new Set(['hide', 'show', 'status', 'error']),
    reducer: (s, p) => {
      const next = { ...s };
      if (typeof p.hidden === 'boolean') next.hidden = p.hidden;
      return next;
    },
  });

  const hidden = data.hidden;

  const hideApp = useCallback(async () => {
    try {
      await send('visibility', 'hide');
    } catch {}
    setModal('none');
  }, [send]);

  const showApp = useCallback(async () => {
    try {
      await send('visibility', 'show');
    } catch {}
  }, [send]);

  const checkStatus = useCallback(async () => {
    try {
      await send('visibility', 'status');
    } catch {}
  }, [send]);

  useAutoFetch({
    hasData: false,
    commandStatus,
    fetchFn: async () => {
      if (online) await checkStatus();
    },
  });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        checkStatus();
      },
      clientId,
    );
    return unsub;
  }, [clientId, checkStatus]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:visibility',
      (cid: string, p: VisPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const msg =
            p.error ||
            (p.originalAction === 'hide'
              ? 'Failed to hide app on device'
              : p.originalAction === 'show'
                ? 'Failed to show app on device'
                : 'Visibility command failed');
          toast.error(msg);
          return;
        }
        if (p.action === 'hide') {
          if (p.hidden) toast.success('App hidden from launcher');
          else toast.error('Failed to hide app');
        }
        if (p.action === 'show') {
          if (!p.hidden) toast.success('App is now visible');
          else toast.error('Failed to show app');
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useRefreshShortcut(checkStatus);

  const fasonActions = [
    {
      label: 'Export JSON',
      icon: FileJson,
      onClick: () => {
        import('@/shared/export').then(({ exportJSON, timestampedFilename }) => {
          exportJSON({ hidden, timestamp: new Date().toISOString() }, timestampedFilename('fason-status'));
        });
      },
    },
    { label: 'Clear Data', icon: Trash2, onClick: clearData, variant: 'destructive' as const },
  ];

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  subtitleParts.push(hidden ? 'Hidden' : 'Visible');
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="App Visibility"
        subtitle={subtitle}
        badge={
          hidden
            ? { label: 'Hidden', variant: 'warning', dot: true }
            : { label: 'Visible', variant: 'success', dot: true }
        }
        actions={[
          {
            label: 'Check Status',
            icon: RefreshCw,
            onClick: checkStatus,
            disabled: commandStatus === 'sending',
            variant: 'outline',
          },
        ]}
        moreActions={<DataActionsMenu actions={fasonActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {error && <ErrorAlert message={error} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={3} variant="cards" />
      ) : (
        <>
          <Card className={cn('border animate-in', hidden ? 'border-warning/30' : 'border-success/30')}>
            <CardContent className="py-10 text-center">
              <div className="relative mb-4 inline-block">
                <div
                  className={cn('absolute inset-0 rounded-full blur-xl', hidden ? 'bg-warning/10' : 'bg-success/10')}
                />
                <div
                  className={cn(
                    'relative flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline',
                    hidden ? 'bg-warning/10' : 'bg-success/10',
                  )}
                >
                  {hidden ? <EyeOff className="h-8 w-8 text-warning" /> : <Eye className="h-8 w-8 text-success" />}
                </div>
              </div>
              <h4 className="text-lg font-semibold mb-1">App is {hidden ? 'Hidden' : 'Visible'}</h4>
              <p className="text-xs text-muted-foreground mb-5 max-w-xs mx-auto">
                {hidden
                  ? 'The app icon is hidden from the device launcher. The app still runs in the background.'
                  : 'The app icon is visible in the device launcher.'}
              </p>
              <div className="flex gap-2 justify-center mb-4">
                <Button onClick={() => setModal('hide')} variant="destructive" disabled={!!hidden || !online} size="sm">
                  <EyeOff className="h-3.5 w-3.5" /> Hide App
                </Button>
                <Button
                  onClick={showApp}
                  disabled={!hidden || !online || commandStatus === 'sending'}
                  loading={commandStatus === 'sending'}
                  size="sm"
                >
                  <Eye className="h-3.5 w-3.5" /> Show App
                </Button>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <Badge variant={hidden ? 'warning' : 'success'} dot>
                  {hidden ? 'Hidden from Launcher' : 'Visible in Launcher'}
                </Badge>
                {lastUpdated && (
                  <Badge variant="outline">
                    <Clock className="h-3 w-3" /> Updated {timeAgo(lastUpdated)}
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 stagger">
            {hidden && (
              <Card className="border-primary/20">
                <CardContent className="py-4">
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <Phone className="h-4 w-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">Emergency Unhide</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        If the server is unreachable, dial this code to bring the icon back:
                      </p>
                      <div className="mt-2 inline-flex items-center gap-2 bg-inset rounded-md px-3 py-1.5 font-mono text-sm font-medium tracking-wider border border-hairline">
                        *#*#32766#*#*
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-1.5">
                        32766 = FASON on T9 keypad (F=3, A=2, S=7, O=6, N=6)
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

          </div>
        </>
      )}

      <Dialog
        open={modal === 'hide'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" /> Hide App?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                The icon disappears from the launcher and app drawer, the service keeps running in the background.
              </p>
              <div className="rounded-md bg-primary/5 border border-primary/20 p-3 space-y-1.5">
                <p className="text-xs font-medium text-primary">To unhide later:</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Dashboard:</span>
                  <span className="text-xs font-medium">Use "Show App" button</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">On device:</span>
                  <span className="text-xs font-mono font-medium">*#*#32766#*#*</span>
                </div>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')} disabled={commandStatus === 'sending'}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={hideApp}
              disabled={commandStatus === 'sending'}
              loading={commandStatus === 'sending'}
            >
              <EyeOff className="h-3.5 w-3.5" /> Hide
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
