import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, DeviceInfo } from '@/shared/types';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import {
  DevicePageHeader,
  EmptyState,
  ErrorAlert,
  SectionCard,
  LoadingSkeleton,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Smartphone,
  Battery,
  HardDrive,
  Wifi,
  Monitor,
  Phone as PhoneIcon,
  FileJson,
  Trash2,
  Cpu,
  Settings,
  User,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
} from 'lucide-react';
import { formatDate, formatBytes, safeNum, timeAgo, isPermDenied, formatVoltage } from '@/shared/utils';
import { toast } from '@/components/ui/toast-store';
interface InfoPayload {
  action: string;
  deviceInfo?: DeviceInfo;
  error?: string;
  originalAction?: string;
}

export default function DeviceInfoPage() {
  const { client, clientId, online } = useOutletContext<DeviceOutletContext>();

  const {
    data: deviceInfo,
    loading,
    error,
    refresh,
    lastUpdated,
    send,
    commandStatus,
    commandSummary,
    clearData,
  } = useDeviceData<DeviceInfo | null, InfoPayload>({
    clientId,
    page: 'info',
    eventName: 'client:device',
    extractSnapshot: (d) => (d.deviceInfo as DeviceInfo) || null,
    initialValue: null,
    reducer: (s, p) => (p.action === 'info' && p.deviceInfo ? p.deviceInfo : s),
    skipRefreshOnActions: new Set(['info', 'error']),
  });

  const fetchInfo = useCallback(async () => {
    try {
      await send('device', 'info');
    } catch {}
  }, [send]);

  useAutoFetch({ hasData: !!deviceInfo, commandStatus, fetchFn: fetchInfo });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchInfo();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchInfo]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:device',
      (cid: string, p: InfoPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          toast.error('Device info error', p.error || 'Failed to retrieve device info');
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useRefreshShortcut(fetchInfo);

  const [liveUptime, setLiveUptime] = useState<string>('');
  useEffect(() => {
    if (!deviceInfo?.system?.bootTime) return;
    const tick = () => {
      const bootMs = deviceInfo.system!.bootTime! * 1000;
      const elapsed = Date.now() - bootMs;
      if (elapsed <= 0) {
        setLiveUptime('');
        return;
      }
      const secs = Math.floor(elapsed / 1000);
      const days = Math.floor(secs / 86400);
      const hours = Math.floor((secs % 86400) / 3600);
      const mins = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      if (days > 0) setLiveUptime(`${days}d ${hours}h ${mins}m ${s}s`);
      else if (hours > 0) setLiveUptime(`${hours}h ${mins}m ${s}s`);
      else if (mins > 0) setLiveUptime(`${mins}m ${s}s`);
      else setLiveUptime(`${s}s`);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceInfo?.system?.bootTime]);

  if (!client) return <LoadingSkeleton rows={4} variant="cards" />;

  const infoActions = [
    {
      label: 'Export JSON',
      icon: FileJson,
      onClick: () => {
        import('@/shared/export').then(({ exportJSON, timestampedFilename }) => {
          exportJSON(deviceInfo || {}, timestampedFilename('device-info'));
        });
      },
      disabled: !deviceInfo,
    },
    { label: 'Clear Data', icon: Trash2, onClick: clearData, variant: 'destructive' as const, disabled: !deviceInfo },
  ];

  const batteryLevel = safeNum(deviceInfo?.battery?.level, 0);
  const batteryColor = batteryLevel > 50 ? 'bg-success' : batteryLevel > 20 ? 'bg-warning' : 'bg-destructive';
  const memTotal = safeNum(deviceInfo?.memory?.total, 0);
  const memUsed = safeNum(deviceInfo?.memory?.used, 0);
  const memFree = safeNum(deviceInfo?.memory?.free, 0);
  const memPercent = memTotal > 0 ? Math.round((memUsed / memTotal) * 100) : 0;
  const storTotal = safeNum(deviceInfo?.storage?.total, 0);
  const storUsed = safeNum(deviceInfo?.storage?.used, 0);
  const storFree = safeNum(deviceInfo?.storage?.free, 0);
  const storPercent = storTotal > 0 ? Math.round((storUsed / storTotal) * 100) : 0;

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  if (deviceInfo?.network?.type) subtitleParts.push(deviceInfo.network.type);
  if (batteryLevel > 0) subtitleParts.push(`${batteryLevel}% battery`);
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'Hardware and system details';

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Device Information"
        subtitle={subtitle}
        actions={[
          { label: 'Refresh', icon: Smartphone, onClick: fetchInfo, disabled: loading || commandStatus === 'sending' },
        ]}
        moreActions={<DataActionsMenu actions={infoActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />
      {error && <ErrorAlert message={error} onRetry={refresh} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 stagger">
        <Card>
          <CardContent className="flex items-center gap-3 p-3.5 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <div className="absolute inset-0 rounded-md bg-primary/15 blur-md" aria-hidden="true" />
              <Smartphone className="relative h-4.5 w-4.5 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{client.deviceModel || 'Unknown'}</p>
              <p className="truncate text-xs text-muted-foreground">
                {client.deviceBrand} Android {client.deviceVersion}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-3.5 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <div className="absolute inset-0 rounded-md bg-primary/15 blur-md" aria-hidden="true" />
              <Wifi className="relative h-4.5 w-4.5 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium font-mono">
                {deviceInfo?.network?.ipAddress || client.ip || 'N/A'}
              </p>
              <p className="truncate text-xs text-muted-foreground">{client.city || client.country || 'Unknown'}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-3.5 transition-shadow duration-200 hover:shadow-elevation-2">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <div className="absolute inset-0 rounded-md bg-primary/15 blur-md" aria-hidden="true" />
              <PhoneIcon className="relative h-4.5 w-4.5 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {deviceInfo?.phone?.line1Number && !isPermDenied(deviceInfo.phone.line1Number)
                  ? deviceInfo.phone.line1Number
                  : 'No phone number'}
              </p>
              <p className="text-xs text-muted-foreground">
                Reconnects: <span className="tabular-nums">{client.reconnectCount}</span>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {loading && !error && !deviceInfo ? (
        <LoadingSkeleton rows={4} variant="cards" />
      ) : deviceInfo ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {deviceInfo.battery && (
            <SectionCard title="Battery" icon={Battery}>
              <div className="space-y-3">
                <StatBar label="Level" percent={batteryLevel} color={batteryColor} />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <KV label="Charging" value={deviceInfo.battery.charging ? 'Yes' : 'No'} />
                  <KV label="Status" value={deviceInfo.battery.status || 'N/A'} />
                  <KV
                    label="Temp"
                    value={deviceInfo.battery.temperature != null ? `${deviceInfo.battery.temperature}°C` : 'N/A'}
                  />
                  <KV label="Voltage" value={formatVoltage(deviceInfo.battery.voltage)} />
                  <KV label="Technology" value={deviceInfo.battery.technology || 'N/A'} />
                  <KV label="Health" value={deviceInfo.battery.health || 'N/A'} />
                </div>
              </div>
            </SectionCard>
          )}
          {deviceInfo.memory && (
            <SectionCard title="Memory (RAM)" icon={HardDrive}>
              <div className="space-y-3">
                <StatBar label="Used" percent={memPercent} color="bg-primary" />
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <KV label="Total" value={formatBytes(memTotal)} />
                  <KV label="Used" value={formatBytes(memUsed)} />
                  <KV label="Free" value={formatBytes(memFree)} />
                </div>
                {deviceInfo.memory.lowMemory && <p className="text-[10px] text-warning">Low memory condition</p>}
              </div>
            </SectionCard>
          )}
          {deviceInfo.storage && (
            <SectionCard title="Storage" icon={HardDrive}>
              <div className="space-y-3">
                <StatBar
                  label="Used"
                  percent={storPercent}
                  color={storPercent > 90 ? 'bg-destructive' : storPercent > 70 ? 'bg-warning' : 'bg-primary'}
                />
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <KV label="Total" value={formatBytes(storTotal)} />
                  <KV label="Used" value={formatBytes(storUsed)} />
                  <KV label="Free" value={formatBytes(storFree)} />
                </div>
                {deviceInfo.storage.hasSdCard && deviceInfo.storage.externalTotal != null && (
                  <p className="text-[10px] text-muted-foreground">
                    SD: {formatBytes(deviceInfo.storage.externalTotal)} (
                    {formatBytes(deviceInfo.storage.externalFree ?? 0)} free)
                  </p>
                )}
              </div>
            </SectionCard>
          )}
          {deviceInfo.network && (
            <SectionCard title="Network" icon={Wifi}>
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <KV label="Type" value={deviceInfo.network.type || 'N/A'} />
                  <KV label="Carrier" value={deviceInfo.network.carrier || 'N/A'} />
                  <KV label="IP Address" value={deviceInfo.network.ipAddress || 'N/A'} mono />
                  <KV label="MAC Address" value={deviceInfo.network.macAddress || 'N/A'} mono />
                </div>
                {deviceInfo.network.wifi && (
                  <div className="border-t border-hairline pt-2">
                    <p className="mb-1 font-medium">WiFi: {deviceInfo.network.wifi.ssid || 'N/A'}</p>
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-muted-foreground">
                      <div>BSSID: {deviceInfo.network.wifi.bssid || 'N/A'}</div>
                      <div>Signal: {deviceInfo.network.wifi.rssi ?? 'N/A'} dBm</div>
                      <div>Link: {deviceInfo.network.wifi.linkSpeed ?? 'N/A'} Mbps</div>
                      <div>Freq: {deviceInfo.network.wifi.frequency ?? 'N/A'} MHz</div>
                    </div>
                  </div>
                )}
              </div>
            </SectionCard>
          )}
          {deviceInfo.screen && (
            <SectionCard title="Screen" icon={Monitor}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <KV
                  label="Resolution"
                  value={`${safeNum(deviceInfo.screen.width, 0)} × ${safeNum(deviceInfo.screen.height, 0)}`}
                />
                <KV
                  label="Density"
                  value={`${safeNum(deviceInfo.screen.densityDpi ?? deviceInfo.screen.density, 0)} dpi`}
                />
                <KV label="Orientation" value={deviceInfo.screen.orientation || 'N/A'} />
                <KV
                  label="Refresh Rate"
                  value={deviceInfo.screen.refreshRate ? `${deviceInfo.screen.refreshRate.toFixed(1)} Hz` : 'N/A'}
                />
              </div>
            </SectionCard>
          )}
          {deviceInfo.phone && (
            <SectionCard title="Phone & SIM" icon={PhoneIcon}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <SensitiveRow label="Phone Number" value={deviceInfo.phone.line1Number} />
                <SensitiveRow label="IMEI" value={deviceInfo.phone.imei} mono />
                <KV label="Carrier" value={deviceInfo.phone.networkOperatorName || 'N/A'} />
                <KV label="Network" value={deviceInfo.phone.networkType || 'N/A'} />
                <KV label="SIM Country" value={deviceInfo.phone.simCountryIso || 'N/A'} />
                <KV label="SIM State" value={deviceInfo.phone.simState || 'N/A'} />
                <KV
                  label="SIM Operator"
                  value={deviceInfo.phone.simOperator || deviceInfo.phone.simOperatorCode || 'N/A'}
                />
                <SensitiveRow label="SIM Serial" value={deviceInfo.phone.simSerial} mono />
              </div>
            </SectionCard>
          )}
          {deviceInfo.system && (
            <SectionCard title="System" icon={Settings}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <KV label="Timezone" value={deviceInfo.system.timezone || 'N/A'} />
                <KV label="Locale" value={deviceInfo.system.locale || 'N/A'} />
                <KV label="Language" value={deviceInfo.system.language || 'N/A'} />
                <KV label="Uptime" value={liveUptime || deviceInfo.system.uptimeFormatted || 'N/A'} />
                <KV label="Rooted" value={deviceInfo.system.rooted ? 'Yes' : 'No'} />
                <KV label="USB Debug" value={deviceInfo.system.adbEnabled ? 'On' : 'Off'} />
                <KV label="Dev Options" value={deviceInfo.system.developerMode ? 'On' : 'Off'} />
                <KV label="Airplane" value={deviceInfo.system.airplaneMode ? 'On' : 'Off'} />
                <KV
                  label="Boot Time"
                  value={
                    deviceInfo.system.bootTime
                      ? formatDate(new Date(deviceInfo.system.bootTime * 1000).toISOString())
                      : 'N/A'
                  }
                />
                <div className="col-span-2">
                  <KV label="Build ID" value={deviceInfo.buildId || 'N/A'} mono />
                </div>
                <div className="col-span-2">
                  <KV label="Security Patch" value={deviceInfo.securityPatch || 'N/A'} />
                </div>
                <div className="col-span-2">
                  <KV label="Build Fingerprint" value={deviceInfo.buildFingerprint || 'N/A'} mono />
                </div>
                <div className="col-span-2">
                  <SensitiveRow label="Serial" value={deviceInfo.serial} mono />
                </div>
              </div>
            </SectionCard>
          )}
          {deviceInfo.cpu && (
            <SectionCard title="CPU" icon={Cpu}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <KV label="ABI" value={deviceInfo.cpu.abi || 'N/A'} />
                <KV label="Cores" value={String(deviceInfo.cpu.cores || 'N/A')} />
                <KV label="Model" value={deviceInfo.cpu.model || 'N/A'} />
                <KV label="Max Freq" value={deviceInfo.cpu.maxFreq ? `${deviceInfo.cpu.maxFreq} MHz` : 'N/A'} />
                <KV label="Min Freq" value={deviceInfo.cpu.minFreq ? `${deviceInfo.cpu.minFreq} MHz` : 'N/A'} />
                <KV label="Cur Freq" value={deviceInfo.cpu.curFreq ? `${deviceInfo.cpu.curFreq} MHz` : 'N/A'} />
              </div>
            </SectionCard>
          )}
          {deviceInfo.gpu && (
            <SectionCard title="GPU" icon={Monitor}>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <KV label="Version" value={deviceInfo.gpu.version || 'N/A'} />
                <KV label="GL ES Version" value={deviceInfo.gpu.glEsVersion || 'N/A'} mono />
                <KV label="Renderer" value={deviceInfo.gpu.renderer || 'N/A'} />
                <KV label="Vendor" value={deviceInfo.gpu.vendor || 'N/A'} />
              </div>
            </SectionCard>
          )}
          {deviceInfo.accounts && deviceInfo.accounts.length > 0 && (
            <SectionCard title={`Accounts (${deviceInfo.accounts.length})`} icon={User}>
              <CollapsibleAccounts accounts={deviceInfo.accounts} />
            </SectionCard>
          )}
        </div>
      ) : (
        <EmptyState
          icon={Smartphone}
          title="No device info available"
          description="Click Refresh to request device information"
          action={{
            label: 'Refresh',
            onClick: fetchInfo,
            disabled: loading || commandStatus === 'sending',
            loading: commandStatus === 'sending',
          }}
        />
      )}
    </div>
  );
}

function StatBar({ label, percent, color }: { label: string; percent: number; color: string }) {
  const pct = Math.max(0, Math.min(100, percent));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function KV({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <span className="text-muted-foreground">{label}</span>
      <p className={`truncate font-medium ${mono ? 'font-mono text-[10px]' : ''}`}>{value}</p>
    </div>
  );
}

function CopyableRow({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const hasValue = value && !isPermDenied(value);
  const handleCopy = async () => {
    if (!hasValue) return;
    try {
      await navigator.clipboard.writeText(value!);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <div className="min-w-0">
        <span className="text-muted-foreground">{label}</span>
        <p
          className={`truncate font-medium ${mono ? 'font-mono text-[10px]' : ''} ${!hasValue ? 'text-muted-foreground/60' : ''}`}
        >
          {value || 'N/A'}
        </p>
      </div>
      {hasValue && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-6 w-6 shrink-0"
          onClick={handleCopy}
          data-tooltip={`Copy ${label}`}
        >
          {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        </Button>
      )}
    </div>
  );
}

function SensitiveRow({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  if (isPermDenied(value)) {
    return (
      <div className="flex items-center gap-1.5">
        <div>
          <span className="text-muted-foreground">{label}</span>
          <p className="flex items-center gap-1 font-medium text-[10px] text-muted-foreground/60">
            <Lock className="h-3 w-3" /> Permission denied
          </p>
        </div>
      </div>
    );
  }
  return <CopyableRow label={label} value={value} mono={mono} />;
}

function CollapsibleAccounts({ accounts }: { accounts: Array<{ name: string; type: string }> }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setExpanded(!expanded)}
        className="w-full justify-between text-xs h-8"
      >
        <span>
          {accounts.length} account{accounts.length === 1 ? '' : 's'}
        </span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </Button>
      {expanded && (
        <div className="mt-1 max-h-40 space-y-1 overflow-y-auto">
          {accounts.map((acc, i) => (
            <div
              key={i}
              className="flex items-center justify-between border-b border-hairline py-1 text-xs last:border-0"
            >
              <span className="truncate font-medium">{acc.name}</span>
              <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">{acc.type}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
