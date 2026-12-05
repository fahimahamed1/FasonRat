import { useState, useCallback, useEffect, useMemo, useDeferredValue, memo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, WifiNetwork } from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import {
  DevicePageHeader,
  EmptyState,
  ErrorAlert,
  StatusBadge,
  LoadingSkeleton,
  SectionCard,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/search-input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast-store';
import { Wifi, WifiOff, RotateCw, Copy, Check, Lock, Globe, QrCode, Info } from 'lucide-react';
import { cn, timeAgo } from '@/shared/utils';
import { useConfirm } from '@/components/ConfirmDialog';
import { buildWifiQRString } from '@/shared/utils/qr';
import { QRCodeView } from '@/components/QRCodeView';

interface WifiState {
  networks: WifiNetwork[];
  error: string | null;
}
interface WifiPayload {
  action: string;
  networks?: WifiNetwork[];
  error?: string;
  connected?: boolean;
  ssid?: string;
  success?: boolean;
  originalAction?: string;
  enabled?: boolean;
  bssid?: string;
  rssi?: number;
  linkSpeed?: number;
  frequency?: number;
  ipAddress?: string;
  supplicantState?: string;
  disconnected?: boolean;
  applied?: boolean;
}

interface WifiStateInfo {
  enabled: boolean;
  connected: boolean;
  ssid: string;
  bssid: string;
  rssi?: number;
  linkSpeed?: number;
  frequency?: number;
  ipAddress?: string;
  supplicantState?: string;
}

type SecurityFilter = 'all' | 'secure' | 'open';
type SortKey = 'signal' | 'ssid' | 'security';

function getSignalStrength(level?: number) {
  if (level == null) return 1;
  if (level >= -50) return 4;
  if (level >= -60) return 3;
  if (level >= -70) return 2;
  return 1;
}
function getSignalColor(bars: number) {
  if (bars >= 3) return 'text-success';
  if (bars >= 2) return 'text-warning';
  return 'text-destructive';
}
function parseSecurity(caps: string): string {
  if (!caps) return 'Open';
  const parts: string[] = [];
  if (caps.includes('WPA3')) parts.push('WPA3');
  if (caps.includes('WPA2')) parts.push('WPA2');
  if (caps.includes('WPA') && !caps.includes('WPA2') && !caps.includes('WPA3')) parts.push('WPA');
  if (caps.includes('WEP')) parts.push('WEP');
  if (caps.includes('SAE')) parts.push('SAE');
  if (caps.includes('OWE')) parts.push('OWE');
  return parts.length > 0 ? parts.join('/') : 'Open';
}

function SignalBars({ bars, scale = 'sm' }: { bars: number; scale?: 'sm' | 'md' }) {
  const heights = scale === 'md' ? [4, 6, 8, 10] : [3, 5, 7, 9];
  return (
    <div className="flex items-end gap-0.5">
      {heights.map((h, j) => (
        <div
          key={j}
          className={cn('w-1 rounded-sm', j < bars ? getSignalColor(bars) : 'bg-muted')}
          style={{ height: `${h + 2}px` }}
        />
      ))}
    </div>
  );
}

export default function WifiPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [search, setSearch] = useState('');
  const [securityFilter, setSecurityFilter] = useState<SecurityFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('signal');
  const [modal, setModal] = useState<'none' | 'connect'>('none');
  const [connectSSID, setConnectSSID] = useState('');
  const [connectPassword, setConnectPassword] = useState('');
  const [connectHidden, setConnectHidden] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [wifiState, setWifiState] = useState<WifiStateInfo | null>(null);
  const [showConnectionDetail, setShowConnectionDetail] = useState(false);

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary, clearData } = useDeviceData<
    WifiState,
    WifiPayload
  >({
    clientId,
    page: 'wifi',
    eventName: 'client:wifi',
    extractSnapshot: (d) => ({ networks: Array.isArray(d.list) ? d.list : [], error: (d.error as string) || null }),
    initialValue: { networks: [], error: null },
    skipRefreshOnActions: new Set(['scan', 'error', 'connect', 'state', 'disconnect', 'setEnabled']),
    reducer: (s, p) => {
      if (p.action === 'scan' && p.networks) return { networks: p.networks, error: null };
      if (p.action === 'error' && p.error) return { ...s, error: p.error };
      return s;
    },
  });

  const networks = data.networks;
  const wifiError = data.error;
  const dataActions = buildDataActions({ data: networks, exportPrefix: 'wifi', onClear: clearData });

  const scanWifi = useCallback(async () => {
    try {
      await send('wifi', 'scan', { force: false });
    } catch {}
  }, [send]);

  const forceScanWifi = useCallback(async () => {
    try {
      await send('wifi', 'scan', { force: true });
    } catch {}
  }, [send]);

  const fetchWifiState = useCallback(async () => {
    try {
      await send('wifi', 'state');
    } catch {}
  }, [send]);

  const disconnectWifi = useCallback(async () => {
    try {
      await send('wifi', 'disconnect');
    } catch {}
  }, [send]);

  const toggleWifiEnabled = useCallback(
    async (enable: boolean) => {
      if (!enable) {
        const ok = await confirm({
          title: 'Disable WiFi on the device?',
          description: 'You may lose contact with the device until you can reach it physically.',
          confirmLabel: 'Disable WiFi',
          variant: 'destructive',
        });
        if (!ok) return;
      }
      try {
        await send('wifi', 'setEnabled', { enabled: enable });
      } catch {}
    },
    [send, confirm],
  );

  const connectToNetwork = useCallback(async () => {
    if (!connectSSID.trim()) return;
    setConnecting(true);
    try {
      await send('wifi', 'connect', { ssid: connectSSID, password: connectPassword, hidden: connectHidden });

      setModal('none');
      setConnectSSID('');
      setConnectPassword('');
      setConnectHidden(false);
    } catch {
      setConnecting(false);
    }
  }, [send, connectSSID, connectPassword, connectHidden]);

  useAutoFetch({ hasData: networks.length > 0, commandStatus, fetchFn: scanWifi });

  useEffect(() => {
    if (online) fetchWifiState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        scanWifi();
      },
      clientId,
    );
    return unsub;
  }, [clientId, scanWifi]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:wifi',
      (cid: string, p: WifiPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'scan') {
          if (p.networks && p.networks.length > 0) {
            toast.success('Scan complete', `Found ${p.networks.length} networks`);
          } else {
            toast.info('Scan complete', 'No networks found in range');
          }
        }
        if (p.action === 'error' && p.error) {
          const title = p.originalAction === 'connect' ? 'Connection failed' : 'Scan failed';
          toast.error(title, p.error);

          if (p.originalAction === 'connect') setConnecting(false);
        }
        if (p.action === 'connect') {
          setConnecting(false);
          if (p.success) {
            toast.success('Connected', `Connected to ${p.ssid}`);

            fetchWifiState();
          } else toast.error('Connection failed', `Failed to connect to ${p.ssid ?? 'network'}`);
        }
        if (p.action === 'state') {
          setWifiState({
            enabled: p.enabled ?? false,
            connected: p.connected ?? false,
            ssid: p.ssid ?? '',
            bssid: p.bssid ?? '',
            rssi: p.rssi,
            linkSpeed: p.linkSpeed,
            frequency: p.frequency,
            ipAddress: p.ipAddress,
            supplicantState: p.supplicantState,
          });
        }
        if (p.action === 'disconnect') {
          if (p.success) {
            toast.success('Disconnected', 'WiFi disconnected');
            setWifiState(null);
          } else toast.error('Disconnect failed');
        }
        if (p.action === 'setEnabled') {
          if (p.success) toast.success(`WiFi ${p.enabled ? 'enabled' : 'disabled'}`);
          else toast.error('Failed to toggle WiFi (requires Android < 10)');
        }
      },
      clientId,
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  useRefreshShortcut(scanWifi);

  useEffect(() => {
    if (!online) setConnecting(false);
  }, [online]);

  useEffect(() => {
    if (!connecting) return;
    const timer = setTimeout(() => {
      setConnecting(false);
      toast.error('Connection timeout', 'The device did not respond within 45 seconds');

      send('wifi', 'disconnect').catch(() => {});
    }, 45_000);
    return () => clearTimeout(timer);
  }, [connecting, send]);

  const dedupedNetworks = useMemo(() => {
    const seen = new Set<string>();
    return networks.filter((n) => {
      const key = n.bssid || n.ssid || '';
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [networks]);

  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    let list = dedupedNetworks;
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter((n) => (n.ssid || '').toLowerCase().includes(q) || (n.bssid || '').toLowerCase().includes(q));
    }
    if (securityFilter !== 'all') {
      list = list.filter((n) => (securityFilter === 'secure' ? n.secure : !n.secure));
    }
    const sorted = [...list].sort((a, b) => {
      if (sortBy === 'signal') return (b.level ?? -100) - (a.level ?? -100);
      if (sortBy === 'ssid') return (a.ssid || '').localeCompare(b.ssid || '');
      if (sortBy === 'security') return (a.secure ? 1 : 0) - (b.secure ? 1 : 0);
      return 0;
    });
    return sorted;
  }, [dedupedNetworks, deferredSearch, securityFilter, sortBy]);

  const copyText = useCallback(async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  }, []);

  const openConnectDialog = useCallback((net?: WifiNetwork) => {
    setConnectSSID(net?.ssid || '');
    setConnectPassword('');
    setConnectHidden(false);
    setShowQR(false);
    setModal('connect');
  }, []);

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  if (wifiError) subtitleParts.push('Scan error');
  const showFiltered = search.trim() || securityFilter !== 'all';
  if (showFiltered) {
    subtitleParts.push(`${filtered.length} shown · ${networks.length} total`);
  } else {
    subtitleParts.push(`${networks.length} networks found`);
  }
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  const secureCount = useMemo(() => networks.filter((n) => n.secure).length, [networks]);

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="WiFi Networks"
        subtitle={subtitle}
        actions={[
          { label: 'Connect', icon: Wifi, onClick: () => openConnectDialog(), disabled: !online, variant: 'outline' },
          { label: 'Scan', icon: Wifi, onClick: scanWifi, disabled: loading || commandStatus === 'sending' },
          {
            label: 'Force',
            icon: RotateCw,
            onClick: forceScanWifi,
            disabled: commandStatus === 'sending',
            variant: 'outline',
          },
        ]}
        moreActions={<DataActionsMenu actions={dataActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {error && <ErrorAlert message={error} onRetry={refresh} />}
      {wifiError && <StatusBadge label={`Scan Error: ${wifiError}`} status="danger" />}

      {connecting && (
        <div className="flex items-center gap-2 p-2 rounded-md border border-primary/30 bg-primary/5 animate-in-fast">
          <RotateCw className="h-3.5 w-3.5 text-primary animate-spin" />
          <span className="text-xs text-muted-foreground">Connecting on device... (can take up to 45s)</span>
        </div>
      )}

      {loading && !error ? (
        <LoadingSkeleton rows={5} />
      ) : networks.length === 0 ? (
        <EmptyState
          icon={WifiOff}
          title="No WiFi networks found"
          description="Click Scan to detect nearby networks"
          action={{
            label: 'Scan WiFi',
            onClick: scanWifi,
            disabled: loading || !online,
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              placeholder="Search SSID or BSSID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              containerClassName="flex-1 min-w-[200px]"
              className="h-8 text-xs"
            />
            <Tabs>
              <TabsList variant="pill">
                <TabsTrigger variant="pill" active={securityFilter === 'all'} onClick={() => setSecurityFilter('all')}>
                  All
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  active={securityFilter === 'secure'}
                  onClick={() => setSecurityFilter('secure')}
                >
                  <Lock className="h-3 w-3" /> Secure
                </TabsTrigger>
                <TabsTrigger
                  variant="pill"
                  active={securityFilter === 'open'}
                  onClick={() => setSecurityFilter('open')}
                >
                  <Globe className="h-3 w-3" /> Open
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              options={[
                { value: 'signal', label: 'Sort: Signal' },
                { value: 'ssid', label: 'Sort: SSID' },
                { value: 'security', label: 'Sort: Security' },
              ]}
              className="h-8 text-xs w-[150px]"
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={WifiOff} title="No networks match this filter" />
          ) : (
            <SectionCard
              title={`Networks (${filtered.length})`}
              icon={Wifi}
              actions={
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <Badge variant="outline" className="text-[10px]">
                    {secureCount} secure
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {networks.length - secureCount} open
                  </Badge>
                </div>
              }
            >
              <div className="overflow-hidden -mx-3.5 -my-3.5">
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>SSID</TableHead>
                        <TableHead>BSSID</TableHead>
                        <TableHead>Signal</TableHead>
                        <TableHead>Security</TableHead>
                        <TableHead className="hidden lg:table-cell">Channel</TableHead>
                        <TableHead className="hidden lg:table-cell">Flags</TableHead>
                        <TableHead className="w-8"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((net, i) => (
                        <WifiNetworkDesktopRow
                          key={net.bssid || net.ssid || `hidden-${i}`}
                          net={net}
                          index={i}
                          copiedKey={copiedKey}
                          online={online}
                          onCopyText={copyText}
                          onConnect={openConnectDialog}
                          isConnected={!!wifiState?.connected && wifiState.bssid === net.bssid}
                          onShowDetail={() => setShowConnectionDetail(true)}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="space-y-1.5 p-3 md:hidden">
                  {filtered.map((net) => (
                    <WifiNetworkMobileRow
                      key={`m-${net.bssid}`}
                      net={net}
                      online={online}
                      onConnect={openConnectDialog}
                      isConnected={!!wifiState?.connected && wifiState.bssid === net.bssid}
                      onShowDetail={() => setShowConnectionDetail(true)}
                    />
                  ))}
                </div>
              </div>
            </SectionCard>
          )}
        </>
      )}

      <Dialog
        open={modal === 'connect'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setConnectSSID('');
            setConnectPassword('');
            setConnectHidden(false);
            setShowQR(false);
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wifi className="h-4 w-4" /> Connect to Network
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>SSID (network name)</Label>
                <Input
                  placeholder="SSID"
                  value={connectSSID}
                  onChange={(e) => setConnectSSID(e.target.value)}
                  className="h-9 text-sm"
                  disabled={!online || connecting}
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label hint="leave empty for open networks">Password</Label>
                <Input
                  placeholder="Password"
                  value={connectPassword}
                  onChange={(e) => setConnectPassword(e.target.value)}
                  className="h-9 text-sm"
                  type="password"
                  disabled={!online || connecting}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-hairline bg-inset px-3 py-2">
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Hidden network</span>
                  <span className="text-[10px] text-muted-foreground">For networks that do not broadcast their SSID</span>
                </div>
                <Switch
                  checked={connectHidden}
                  onCheckedChange={setConnectHidden}
                  size="sm"
                  disabled={!online || connecting}
                />
              </div>

              {connectSSID.trim() && (
                <div className="pt-2 border-t border-hairline">
                  <button
                    onClick={() => setShowQR((v) => !v)}
                    className="flex items-center gap-2 text-xs text-primary hover:underline"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {showQR ? 'Hide QR Code' : 'Show QR Code for sharing'}
                  </button>
                  {showQR && (
                    <div className="mt-3 flex flex-col items-center gap-3">
                      <QRCodeView
                        value={buildWifiQRString(
                          connectSSID,
                          connectPassword,
                          connectPassword ? 'WPA' : 'nopass',
                          connectHidden,
                        )}
                        size={192}
                        label="Scan with any phone camera to connect"
                        filename={`wifi-${connectSSID.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                      />
                      <p className="text-[10px] text-muted-foreground text-center max-w-xs">
                        Standard WiFi QR format, works with Android and iOS cameras.
                        {connectPassword ? ' Includes the password.' : ' Open network, no password in the QR.'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setConnectSSID('');
                setConnectPassword('');
                setConnectHidden(false);
                setShowQR(false);
              }}
              disabled={connecting}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={connectToNetwork}
              disabled={!connectSSID.trim() || !online || connecting}
              loading={connecting}
            >
              <Wifi className="h-3.5 w-3.5" /> {connecting ? 'Connecting...' : 'Connect'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {}
      {showConnectionDetail && wifiState && wifiState.enabled && (
        <SectionCard
          title="Current Connection"
          icon={Wifi}
          actions={
            <button
              onClick={() => setShowConnectionDetail(false)}
              className="text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Close details"
            >
              ✕
            </button>
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-1 stagger">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Status</div>
              <div className="text-sm font-medium">{wifiState.connected ? 'Connected' : 'Disconnected'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">SSID</div>
              <div className="text-sm font-medium truncate">{wifiState.ssid || '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">IP Address</div>
              <div className="text-sm font-mono">{wifiState.ipAddress || '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Signal</div>
              <div className="flex items-center gap-1.5">
                <SignalBars bars={getSignalStrength(wifiState.rssi)} />
                <span className="text-xs tabular-nums">{wifiState.rssi ?? '-'} dBm</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">BSSID</div>
              <div className="text-xs font-mono truncate">{wifiState.bssid || '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Link Speed</div>
              <div className="text-sm tabular-nums">{wifiState.linkSpeed ? `${wifiState.linkSpeed} Mbps` : '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Frequency</div>
              <div className="text-sm tabular-nums">{wifiState.frequency ? `${wifiState.frequency} MHz` : '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">State</div>
              <div className="text-xs">{wifiState.supplicantState || '-'}</div>
            </div>
          </div>
          {wifiState.connected && (
            <div className="mt-2 pt-2 border-t border-hairline">
              <Button
                variant="outline"
                size="sm"
                onClick={disconnectWifi}
                disabled={!online || commandStatus === 'sending'}
              >
                <WifiOff className="h-3.5 w-3.5" /> Disconnect
              </Button>
              <Button variant="ghost" size="sm" onClick={fetchWifiState} disabled={!online} className="ml-2">
                <RotateCw className="h-3.5 w-3.5" /> Refresh State
              </Button>
            </div>
          )}
          <div className="mt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => toggleWifiEnabled(!wifiState.enabled)}
              disabled={!online || commandStatus === 'sending'}
              className="text-xs"
            >
              {wifiState.enabled ? 'Disable WiFi' : 'Enable WiFi'}
            </Button>
          </div>
        </SectionCard>
      )}

      {confirmDialog}
    </div>
  );
}

interface WifiNetworkDesktopRowProps {
  net: WifiNetwork;
  index: number;
  copiedKey: string | null;
  online: boolean;
  onCopyText: (text: string, key: string, label: string) => void;
  onConnect: (net?: WifiNetwork) => void;
  isConnected: boolean;
  onShowDetail: () => void;
}

export const WifiNetworkDesktopRow = memo(function WifiNetworkDesktopRow({
  net,
  index,
  copiedKey,
  online,
  onCopyText,
  onConnect,
  isConnected,
  onShowDetail,
}: WifiNetworkDesktopRowProps) {
  const bars = getSignalStrength(net.level);
  const security = parseSecurity(net.capabilities);
  return (
    <TableRow className="group">
      <TableCell className="font-medium text-xs">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
              net.secure ? 'bg-primary/10 text-primary' : 'bg-success/10 text-success',
            )}
          >
            {net.secure ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
          </span>
          <span className="truncate">{net.ssid || 'Hidden'}</span>
          {isConnected && (
            <Badge variant="success" dot className="text-[9px]">
              Connected
            </Badge>
          )}
          <button
            onClick={() => onCopyText(net.ssid, `ssid-${index}`, 'SSID')}
            className="opacity-0 group-hover:opacity-100 transition-opacity"
            data-tooltip="Copy SSID"
          >
            {copiedKey === `ssid-${index}` ? (
              <Check className="h-3 w-3 text-success" />
            ) : (
              <Copy className="h-3 w-3 text-muted-foreground" />
            )}
          </button>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] text-muted-foreground">{net.bssid || '-'}</span>
          <button
            onClick={() => onCopyText(net.bssid, `bssid-${index}`, 'BSSID')}
            className="opacity-0 group-hover:opacity-100 transition-opacity"
            data-tooltip="Copy BSSID"
          >
            {copiedKey === `bssid-${index}` ? (
              <Check className="h-3 w-3 text-success" />
            ) : (
              <Copy className="h-3 w-3 text-muted-foreground" />
            )}
          </button>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <SignalBars bars={bars} />
          <span className="text-[10px] text-muted-foreground tabular-nums">{net.level || '-'} dBm</span>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant={net.secure ? 'default' : 'outline'} className="text-[10px]">
          {security}
        </Badge>
      </TableCell>
      <TableCell className="text-xs hidden lg:table-cell tabular-nums">
        {net.frequency ? `${net.frequency} MHz` : '-'}
        {net.channel ? ` (ch ${net.channel})` : ''}
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <div className="flex gap-1">
          {net.wpa3 && (
            <Badge variant="secondary" className="text-[9px]">
              WPA3
            </Badge>
          )}
          {net.wifi6 && (
            <Badge variant="secondary" className="text-[9px]">
              Wi-Fi 6
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          {isConnected && (
            <Button variant="ghost" size="icon-sm" onClick={onShowDetail} data-tooltip="Connection details">
              <Info className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className="opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={() => onConnect(net)}
            disabled={!online}
            data-tooltip="Connect"
          >
            <Wifi className="h-3.5 w-3.5" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
});

interface WifiNetworkMobileRowProps {
  net: WifiNetwork;
  online: boolean;
  onConnect: (net?: WifiNetwork) => void;
  isConnected: boolean;
  onShowDetail: () => void;
}

export const WifiNetworkMobileRow = memo(function WifiNetworkMobileRow({
  net,
  online,
  onConnect,
  isConnected,
  onShowDetail,
}: WifiNetworkMobileRowProps) {
  const bars = getSignalStrength(net.level);
  const security = parseSecurity(net.capabilities);
  return (
    <div className="rounded-md border border-hairline bg-card p-3 hover:border-primary/30 transition-colors">
      <div className="flex items-center gap-3">
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
            net.secure ? 'bg-primary/10 text-primary' : 'bg-success/10 text-success',
          )}
        >
          {net.secure ? <Lock className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-medium">{net.ssid || 'Hidden'}</p>
          {isConnected && (
            <Badge variant="success" dot className="text-[9px]">
              Connected
            </Badge>
          )}
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <SignalBars bars={bars} scale="md" />
            <span className="text-[10px] text-muted-foreground tabular-nums">{net.level || '-'} dBm</span>
            <span className="font-mono text-[10px] text-muted-foreground truncate">{net.bssid || '-'}</span>
          </div>
        </div>
        <Badge variant={net.secure ? 'default' : 'outline'} className="text-[9px] shrink-0">
          {security}
        </Badge>
        {isConnected && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onShowDetail}
            data-tooltip="Details"
            aria-label="Connection details"
          >
            <Info className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={() => onConnect(net)} disabled={!online} data-tooltip="Connect">
          <Wifi className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
});
