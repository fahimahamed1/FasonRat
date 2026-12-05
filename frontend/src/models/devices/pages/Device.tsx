import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Outlet } from 'react-router-dom';
import { clientsApi } from '@/models/devices/api';
import { fetchAuthBlob } from '@/lib/api-client';
import { onTypedEvent } from '@/lib/socket-client';
import type { ClientDevice, DeviceOutletContext } from '@/shared/types';
import { useCan } from '@/hooks/usePermission';
import { useDevicesStore } from '@/models/devices/store';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { DeviceSidebar } from '@/components/device/DeviceSidebar';
import { RefreshCw, Trash2, AlertCircle, Download, Loader2, ArrowLeft } from 'lucide-react';
import { cn } from '@/shared/utils';

export default function DevicePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const canDownload = useCan('files:download');
  const canView = useCan('device:view');
  const canExport = canDownload && canView;
  const canDelete = useCan('device:delete');
  const deleteDeviceFromStore = useDevicesStore((s) => s.deleteDevice);
  const [client, setClient] = useState<ClientDevice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadClient = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await clientsApi.getOne(id);
      if (res.data.success) {
        setClient(res.data.data);
      } else {
        setError('Device not found');
      }
    } catch {
      setError('Failed to load device. It may not exist or server is unreachable.');
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    loadClient();
  }, [loadClient]);

  useEffect(() => {
    if (!id) return;
    const unsubConnect = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== id) return;
        setClient((prev) => (prev ? { ...prev, online: true } : prev));

        void loadClient();
      },
      id,
    );
    const unsubDisconnect = onTypedEvent(
      'client:disconnect',
      (cid: string) => {
        if (cid !== id) return;
        setClient((prev) => (prev ? { ...prev, online: false } : prev));
      },
      id,
    );
    return () => {
      unsubConnect();
      unsubDisconnect();
    };
  }, [id, loadClient]);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleExport = async () => {
    if (!id) return;
    setExporting(true);
    setActionError(null);
    try {
      const blob = await fetchAuthBlob(`/api/client/${id}/export`);
      if (!blob) throw new Error('Export failed');
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fasonrat-data-${id}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to export device data';
      setActionError(msg);
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    setActionError(null);
    try {
      const ok = await deleteDeviceFromStore(id);
      if (ok) {
        navigate('/devices');
      } else {
        setActionError('Delete failed. Device may already be removed.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete device';
      setActionError(msg);
    }
    setShowDeleteConfirm(false);
  };

  if (loading && !client) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 animate-in">
          <div className="relative h-10 w-10" aria-hidden="true">
            <div className="absolute inset-0 rounded-full bg-primary/20 blur-md animate-pulse-soft" />
            <RefreshCw className="relative h-10 w-10 animate-spin text-primary" />
          </div>
          <p className="text-xs text-muted-foreground">Loading device...</p>
        </div>
      </div>
    );
  }

  if (error && !client) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="max-w-md space-y-4 text-center animate-scale-in">
          <div className="relative mx-auto h-16 w-16" aria-hidden="true">
            <div className="absolute inset-0 rounded-2xl bg-destructive/20 blur-xl animate-pulse-soft" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10">
              <AlertCircle className="h-8 w-8 text-destructive" />
            </div>
          </div>
          <h3 className="text-lg font-semibold tracking-tight">Device Not Found</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">{error}</p>
          <div className="flex justify-center gap-2 pt-2">
            <Button onClick={loadClient} variant="outline">
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
            <Button onClick={() => navigate('/devices')} variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back to Devices
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <DeviceSidebar client={client} deviceId={id ?? ''} online={!!client?.online} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {}
        <div className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-hairline bg-card/80 px-3 backdrop-blur-xl safe-top lg:h-14 lg:px-6">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => navigate('/devices')}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Back to devices"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{client?.deviceModel || 'Device'}</p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={loadClient}
            disabled={loading}
            data-tooltip="Refresh"
            className="h-8 w-8"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading ? 'animate-spin' : '')} />
          </Button>
          {canExport && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleExport}
              disabled={exporting}
              data-tooltip="Export"
              className="h-8 w-8 text-muted-foreground hover:text-primary"
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setShowDeleteConfirm(true)}
              data-tooltip="Delete"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {actionError && (
          <div
            className="m-3 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
            role="alert"
            aria-live="assertive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{actionError}</span>
            <button
              onClick={() => setActionError(null)}
              className="ml-auto text-xs hover:text-destructive/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 rounded px-2 py-1"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 pt-3 md:p-6 md:pt-4 lg:p-8 lg:pt-6">
          <Outlet
            context={{ client, clientId: id ?? '', loadClient, online: !!client?.online } satisfies DeviceOutletContext}
          />
        </div>
      </div>

      <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10">
                <Trash2 className="h-4 w-4 text-destructive" />
              </div>
              Delete Device
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Delete <span className="font-medium text-foreground">{client?.deviceModel || 'this device'}</span> and all
              associated data? This cannot be undone.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowDeleteConfirm(false)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDelete}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
