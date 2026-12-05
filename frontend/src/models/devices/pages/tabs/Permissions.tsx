import { useState, useCallback, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, PermissionEntry } from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useVisiblePolling } from '@/hooks/useVisiblePolling';
import {
  DevicePageHeader,
  EmptyState,
  ErrorAlert,
  GridItemCard,
  SectionCard,
  LoadingSkeleton,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/search-input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast-store';
import {
  Shield,
  ShieldCheck,
  ShieldX,
  FolderCog,
  BatteryCharging,
  BellRing,
  Accessibility,
  RotateCw,
  Layers,
  Users,
  MapPin,
  Phone,
  MessageSquare,
  Camera,
  HardDrive,
  Cpu,
  Boxes,
  History,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn, formatDate, timeAgo } from '@/shared/utils';

interface PermChange {
  permission: string;
  from: boolean;
  to: boolean;
}
interface PermHistoryEntry {
  timestamp: string;
  changes: PermChange[];
  summary: string;
}

interface PermsPayload {
  action: string;
  permissions?: PermissionEntry[];
  permission?: string;
  granted?: boolean;
  allGranted?: boolean;
  storageManager?: boolean;
  batteryExemption?: boolean;
  notificationAccess?: boolean;
  accessibility?: boolean;
  overlayPermission?: boolean;
  deviceAdmin?: boolean;
  requested?: boolean;
  type?: string;
  success?: boolean;
  error?: string;
  originalAction?: string;

  changes?: PermChange[];
  changeSummary?: string;
}

const REQUEST_LABELS: Record<string, string> = {
  request: 'App settings',
  request_storage: 'Storage manager settings',
  request_battery: 'Battery optimization settings',
  request_notif: 'Notification access settings',
  request_a11y: 'Accessibility settings',
  request_overlay: 'Overlay settings',
  request_device_admin: 'Device admin settings',
};

interface PermsState {
  list: PermissionEntry[];
  allGranted: boolean;
  storageManager: boolean;
  batteryExemption: boolean;
  notificationAccess: boolean;
  accessibility: boolean;
  overlayPermission: boolean;
  deviceAdmin: boolean;

  history: PermHistoryEntry[];
}

const INITIAL_STATE: PermsState = {
  list: [],
  allGranted: false,
  storageManager: false,
  batteryExemption: false,
  notificationAccess: false,
  accessibility: false,
  overlayPermission: false,
  deviceAdmin: false,
  history: [],
};

const PERM_LABELS: Record<string, string> = {
  'android.permission.CAMERA': 'Camera',
  'android.permission.READ_SMS': 'Read SMS',
  'android.permission.SEND_SMS': 'Send SMS',
  'android.permission.WRITE_SMS': 'Write SMS',
  'android.permission.RECEIVE_SMS': 'Receive SMS',
  'android.permission.READ_PHONE_STATE': 'Read Phone State',
  'android.permission.READ_CALL_LOG': 'Read Call Log',
  'android.permission.WRITE_CALL_LOG': 'Write Call Log',
  'android.permission.CALL_PHONE': 'Call Phone',
  'android.permission.RECORD_AUDIO': 'Record Audio',
  'android.permission.ACCESS_FINE_LOCATION': 'Fine Location',
  'android.permission.ACCESS_COARSE_LOCATION': 'Coarse Location',
  'android.permission.READ_CONTACTS': 'Read Contacts',
  'android.permission.WRITE_CONTACTS': 'Write Contacts',
  'android.permission.GET_ACCOUNTS': 'Get Accounts',
  'android.permission.POST_NOTIFICATIONS': 'Post Notifications',
  'android.permission.READ_MEDIA_IMAGES': 'Read Media Images',
  'android.permission.READ_MEDIA_VIDEO': 'Read Media Video',
  'android.permission.READ_MEDIA_AUDIO': 'Read Media Audio',
  'android.permission.READ_EXTERNAL_STORAGE': 'Read External Storage',
  'android.permission.QUERY_ALL_PACKAGES': 'Query All Packages',
  'android.permission.RECEIVE_BOOT_COMPLETED': 'Receive Boot Completed',
  'android.permission.FOREGROUND_SERVICE': 'Foreground Service',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE': 'FGS Special Use',
  'android.permission.FOREGROUND_SERVICE_LOCATION': 'FGS Location',
  'android.permission.FOREGROUND_SERVICE_CAMERA': 'FGS Camera',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE': 'FGS Microphone',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION': 'FGS Media Projection',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS': 'Ignore Battery Optimizations',
  'android.permission.WAKE_LOCK': 'Wake Lock',
  'android.permission.INTERNET': 'Internet',
  'android.permission.ACCESS_NETWORK_STATE': 'Access Network State',
  'android.permission.ACCESS_WIFI_STATE': 'Access WiFi State',
  'android.permission.CHANGE_WIFI_STATE': 'Change WiFi State',
  'android.permission.MANAGE_EXTERNAL_STORAGE': 'Manage External Storage',
};

const PERM_CATEGORIES: { key: string; label: string; icon: LucideIcon; prefixes: string[] }[] = [
  {
    key: 'contacts',
    label: 'Contacts & Accounts',
    icon: Users,
    prefixes: ['READ_CONTACTS', 'WRITE_CONTACTS', 'GET_ACCOUNTS'],
  },
  { key: 'location', label: 'Location', icon: MapPin, prefixes: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'] },
  {
    key: 'phone',
    label: 'Phone & Calls',
    icon: Phone,
    prefixes: ['READ_PHONE_STATE', 'READ_CALL_LOG', 'WRITE_CALL_LOG', 'CALL_PHONE'],
  },
  { key: 'sms', label: 'SMS', icon: MessageSquare, prefixes: ['READ_SMS', 'SEND_SMS', 'WRITE_SMS', 'RECEIVE_SMS'] },
  { key: 'media', label: 'Camera & Microphone', icon: Camera, prefixes: ['CAMERA', 'RECORD_AUDIO'] },
  {
    key: 'storage',
    label: 'Storage & Media',
    icon: HardDrive,
    prefixes: [
      'READ_MEDIA_IMAGES',
      'READ_MEDIA_VIDEO',
      'READ_MEDIA_AUDIO',
      'READ_EXTERNAL_STORAGE',
      'MANAGE_EXTERNAL_STORAGE',
    ],
  },
  { key: 'notifications', label: 'Notifications', icon: BellRing, prefixes: ['POST_NOTIFICATIONS'] },
  {
    key: 'system',
    label: 'System & Services',
    icon: Cpu,
    prefixes: [
      'QUERY_ALL_PACKAGES',
      'RECEIVE_BOOT_COMPLETED',
      'FOREGROUND_SERVICE',
      'WAKE_LOCK',
      'INTERNET',
      'ACCESS_NETWORK_STATE',
      'ACCESS_WIFI_STATE',
      'CHANGE_WIFI_STATE',
      'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    ],
  },
];

function getPermLabel(perm: string): string {
  return PERM_LABELS[perm] || perm.replace('android.permission.', '').replace(/_/g, ' ');
}

function categorize(perm: string): string {
  const suffix = perm.replace('android.permission.', '');
  for (const cat of PERM_CATEGORIES) {
    if (cat.prefixes.some((p) => suffix === p || suffix.startsWith(`${p}_`))) return cat.key;
  }
  return 'other';
}

export default function PermissionsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'granted' | 'denied'>('all');

  const [historyOpen, setHistoryOpen] = useState(false);

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary, clearData } = useDeviceData<
    PermsState,
    PermsPayload
  >({
    clientId,
    page: 'permissions',
    eventName: 'client:permissions',
    extractSnapshot: (d) => ({
      list: Array.isArray(d.list) ? d.list : [],
      allGranted: !!d.allGranted,
      storageManager: !!d.storageManager,
      batteryExemption: !!d.batteryExemption,
      notificationAccess: !!d.notificationAccess,
      accessibility: !!d.accessibility,
      overlayPermission: !!d.overlayPermission,
      deviceAdmin: !!d.deviceAdmin,

      history: Array.isArray(d.history) ? d.history : [],
    }),
    initialValue: INITIAL_STATE,
    skipRefreshOnActions: new Set([
      'report',
      'check',
      'request',
      'request_storage',
      'request_battery',
      'request_notif',
      'request_a11y',
      'request_overlay',
      'request_device_admin',
    ]),
    reducer: (s, p) => {
      if (p.action === 'report' && Array.isArray(p.permissions)) {
        let history = s.history;
        if (Array.isArray(p.changes) && p.changes.length > 0) {
          const newEntry: PermHistoryEntry = {
            timestamp: new Date().toISOString(),
            changes: p.changes,
            summary: p.changeSummary ?? `${p.changes.length} changes`,
          };
          history = [newEntry, ...s.history].slice(0, 100);

          const granted = p.changes.filter((c) => c.to).length;
          const revoked = p.changes.filter((c) => !c.to).length;
          if (granted > 0)
            toast.success(`Permission granted`, `${granted} permission${granted > 1 ? 's' : ''} now granted on device`);
          if (revoked > 0)
            toast.warning(`Permission revoked`, `${revoked} permission${revoked > 1 ? 's' : ''} revoked on device`);
        }
        return {
          list: p.permissions,
          allGranted: !!p.allGranted,
          storageManager: !!p.storageManager,
          batteryExemption: !!p.batteryExemption,
          notificationAccess: !!p.notificationAccess,
          accessibility: !!p.accessibility,
          overlayPermission: !!p.overlayPermission,
          deviceAdmin: !!p.deviceAdmin,
          history,
        };
      }
      if (p.action === 'check' && p.permission) {
        const granted = p.granted === true;
        const idx = s.list.findIndex((e) => e.permission === p.permission);
        let list: PermissionEntry[];
        if (idx >= 0) {
          list = [...s.list];
          list[idx] = { ...list[idx], granted };
        } else {
          list = [...s.list, { permission: p.permission, granted }];
        }

        const overrides: Partial<typeof s> = {};
        if (typeof p.storageManager === 'boolean') overrides.storageManager = !!p.storageManager;
        if (typeof p.batteryExemption === 'boolean') overrides.batteryExemption = !!p.batteryExemption;
        if (typeof p.notificationAccess === 'boolean') overrides.notificationAccess = !!p.notificationAccess;
        if (typeof p.accessibility === 'boolean') overrides.accessibility = !!p.accessibility;
        if (typeof p.overlayPermission === 'boolean') overrides.overlayPermission = !!p.overlayPermission;
        if (typeof p.deviceAdmin === 'boolean') overrides.deviceAdmin = !!p.deviceAdmin;

        const allGranted =
          typeof p.allGranted === 'boolean' ? p.allGranted : list.length > 0 && list.every((e) => e.granted);
        return { ...s, list, allGranted, ...overrides };
      }

      if (
        p.action === 'request' ||
        p.action === 'request_storage' ||
        p.action === 'request_battery' ||
        p.action === 'request_notif' ||
        p.action === 'request_a11y' ||
        p.action === 'request_overlay' ||
        p.action === 'request_device_admin'
      ) {
        const overrides: Partial<typeof s> = {};
        if (typeof p.storageManager === 'boolean') overrides.storageManager = !!p.storageManager;
        if (typeof p.batteryExemption === 'boolean') overrides.batteryExemption = !!p.batteryExemption;
        if (typeof p.notificationAccess === 'boolean') overrides.notificationAccess = !!p.notificationAccess;
        if (typeof p.accessibility === 'boolean') overrides.accessibility = !!p.accessibility;
        if (typeof p.overlayPermission === 'boolean') overrides.overlayPermission = !!p.overlayPermission;
        if (typeof p.deviceAdmin === 'boolean') overrides.deviceAdmin = !!p.deviceAdmin;
        if (typeof p.allGranted === 'boolean') overrides.allGranted = p.allGranted;
        if (Object.keys(overrides).length === 0) return s;
        return { ...s, ...overrides };
      }
      return s;
    },
  });

  const permissions = data.list;
  const fetchPermissions = useCallback(async () => {
    try {
      await send('permissions', 'report');
    } catch (err: unknown) {
      toast.error('Failed to fetch permissions', err instanceof Error ? err.message : undefined);
    }
  }, [send]);

  const checkPermission = useCallback(
    async (permissionName: string) => {
      try {
        await send('permissions', 'check', { permission: permissionName });
      } catch (err: unknown) {
        toast.error(`Failed to re-check ${permissionName}`, err instanceof Error ? err.message : undefined);
      }
    },
    [send],
  );

  const requestPermission = useCallback(async () => {
    try {
      await send('permissions', 'request');
    } catch (err: unknown) {
      toast.error('Failed to request permissions', err instanceof Error ? err.message : undefined);
    }
  }, [send]);

  const requestSpecial = useCallback(
    async (type: 'storage' | 'battery' | 'notif' | 'a11y' | 'overlay' | 'device_admin') => {
      const action =
        type === 'storage'
          ? 'request_storage'
          : type === 'battery'
            ? 'request_battery'
            : type === 'notif'
              ? 'request_notif'
              : type === 'overlay'
                ? 'request_overlay'
                : type === 'device_admin'
                  ? 'request_device_admin'
                  : 'request_a11y';
      try {
        await send('permissions', action);
      } catch (err: unknown) {
        toast.error(`Failed to request ${type} permission`, err instanceof Error ? err.message : undefined);
      }
    },
    [send],
  );

  useAutoFetch({
    hasData: permissions.length > 0,
    commandStatus,
    fetchFn: async () => {
      if (online) await fetchPermissions();
    },
  });

  useVisiblePolling(
    () => {
      if (online) fetchPermissions();
    },
    60_000,
    [online, fetchPermissions],
  );

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchPermissions();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchPermissions]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:permissions',
      (cid: string, p: PermsPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          toast.error('Permission error', p.error || 'Permission command failed');
        }
        if (
          p.action === 'request' ||
          p.action === 'request_storage' ||
          p.action === 'request_battery' ||
          p.action === 'request_notif' ||
          p.action === 'request_a11y' ||
          p.action === 'request_overlay' ||
          p.action === 'request_device_admin'
        ) {
          const label = REQUEST_LABELS[p.action] ?? 'Settings';

          if (p.granted === true) {
            toast.success(`${label} already granted`);
          } else if (p.success) {
            toast.success(`${label} opened`, 'Grant the permission on the device');
          } else {
            toast.error(`Failed to open ${label.toLowerCase()}`);
          }
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useRefreshShortcut(fetchPermissions);

  const filtered = useMemo(() => {
    let list = permissions;
    if (filter === 'granted') list = list.filter((p) => p.granted);
    else if (filter === 'denied') list = list.filter((p) => !p.granted);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (p) => p.permission.toLowerCase().includes(q) || getPermLabel(p.permission).toLowerCase().includes(q),
      );
    }
    return list;
  }, [permissions, filter, search]);

  const grouped = useMemo(() => {
    const groups: { key: string; label: string; icon: LucideIcon; items: PermissionEntry[] }[] = [];
    for (const cat of PERM_CATEGORIES) {
      const items = filtered.filter((p) => categorize(p.permission) === cat.key);
      if (items.length > 0) groups.push({ key: cat.key, label: cat.label, icon: cat.icon, items });
    }
    const otherItems = filtered.filter((p) => categorize(p.permission) === 'other');
    if (otherItems.length > 0) groups.push({ key: 'other', label: 'Other', icon: Boxes, items: otherItems });
    return groups;
  }, [filtered]);

  const grantedCount = permissions.filter((p) => p.granted).length;
  const deniedCount = permissions.length - grantedCount;
  const busy = commandStatus === 'sending';
  const dataActions = buildDataActions({ data: permissions, exportPrefix: 'permissions', onClear: clearData });

  const specials = [
    { label: 'Storage Manager', icon: FolderCog, granted: data.storageManager, action: 'storage' as const },
    { label: 'Battery Exemption', icon: BatteryCharging, granted: data.batteryExemption, action: 'battery' as const },
    { label: 'Notification Access', icon: BellRing, granted: data.notificationAccess, action: 'notif' as const },
    { label: 'Accessibility', icon: Accessibility, granted: data.accessibility, action: 'a11y' as const },
    { label: 'Overlay', icon: Layers, granted: data.overlayPermission, action: 'overlay' as const },
    { label: 'Device Admin', icon: ShieldAlert, granted: data.deviceAdmin, action: 'device_admin' as const },
  ];

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  subtitleParts.push(`${grantedCount} granted`);
  subtitleParts.push(`${deniedCount} denied`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Permissions"
        subtitle={subtitle}
        badge={data.allGranted ? { label: 'All granted', variant: 'success', dot: true } : undefined}
        actions={[
          {
            label: 'Request',
            icon: Shield,
            onClick: requestPermission,
            disabled: !online || busy,
            loading: busy,
            variant: 'default',
          },
          { label: 'Fetch', icon: RotateCw, onClick: fetchPermissions, disabled: busy, variant: 'outline' },
        ]}
        moreActions={<DataActionsMenu actions={dataActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {error && <ErrorAlert message={error} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={8} variant="cards" />
      ) : permissions.length === 0 &&
        !data.storageManager &&
        !data.batteryExemption &&
        !data.notificationAccess &&
        !data.accessibility &&
        !data.overlayPermission &&
        !data.deviceAdmin ? (
        <EmptyState
          icon={Shield}
          title="No permission data"
          description="Click Fetch to check app permissions"
          action={{ label: 'Fetch Permissions', onClick: fetchPermissions, disabled: busy, loading: busy }}
        />
      ) : (
        <>
          <SectionCard
            title="Special Permissions"
            icon={ShieldCheck}
            actions={
              <Badge variant="secondary" className="tabular-nums">
                {specials.filter((s) => s.granted).length}/{specials.length}
              </Badge>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 stagger">
              {specials.map((sp) => (
                <div
                  key={sp.label}
                  className="flex flex-col items-center gap-1.5 rounded-md border border-hairline bg-card p-3 text-center transition-all duration-150 hover:border-primary/40 hover:shadow-elevation-1 active:scale-[0.98]"
                >
                  <div
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-md',
                      sp.granted ? 'bg-success/10' : 'bg-muted',
                    )}
                  >
                    <sp.icon className={cn('h-4 w-4', sp.granted ? 'text-success' : 'text-muted-foreground')} />
                  </div>
                  <span className="text-[10px] font-medium leading-tight">{sp.label}</span>
                  <Badge variant={sp.granted ? 'success' : 'destructive'} dot>
                    {sp.granted ? 'Granted' : 'Denied'}
                  </Badge>
                  {!sp.granted && (
                    <Button
                      variant="outline"
                      size="xs"
                      className="mt-0.5"
                      onClick={() => requestSpecial(sp.action)}
                      disabled={!online || busy}
                    >
                      Request
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>

          {permissions.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <SearchInput
                placeholder="Search permissions..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                containerClassName="flex-1 min-w-[200px]"
                className="h-8 text-xs"
              />
              <Tabs>
                <TabsList variant="pill">
                  <TabsTrigger variant="pill" active={filter === 'all'} onClick={() => setFilter('all')}>
                    All ({permissions.length})
                  </TabsTrigger>
                  <TabsTrigger variant="pill" active={filter === 'granted'} onClick={() => setFilter('granted')}>
                    Granted ({grantedCount})
                  </TabsTrigger>
                  <TabsTrigger variant="pill" active={filter === 'denied'} onClick={() => setFilter('denied')}>
                    Denied ({deniedCount})
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState icon={Shield} title="No permissions match this filter" />
          ) : (
            <div className="space-y-3">
              {grouped.map((group) => (
                <SectionCard
                  key={group.key}
                  title={group.label}
                  icon={group.icon}
                  actions={
                    <Badge variant="secondary" className="tabular-nums">
                      {group.items.length}
                    </Badge>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 stagger">
                    {group.items.map((perm, i) => (
                      <GridItemCard
                        key={`perm-${perm.permission}-${i}`}
                        icon={
                          perm.granted ? (
                            <ShieldCheck className="h-4 w-4 text-success" />
                          ) : (
                            <ShieldX className="h-4 w-4 text-destructive" />
                          )
                        }
                        title={getPermLabel(perm.permission)}
                        subtitle={perm.permission}
                        badge={
                          <div className="flex items-center gap-1">
                            <Badge variant={perm.granted ? 'success' : 'destructive'} dot>
                              {perm.granted ? 'Granted' : 'Denied'}
                            </Badge>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="h-6 w-6 shrink-0"
                              onClick={() => checkPermission(perm.permission)}
                              disabled={busy || !online}
                              data-tooltip="Re-check"
                              aria-label={`Re-check ${perm.permission} permission`}
                            >
                              <RotateCw className="h-3 w-3" />
                            </Button>
                          </div>
                        }
                      />
                    ))}
                  </div>
                </SectionCard>
              ))}
            </div>
          )}

          {}
          {data.history.length > 0 && (
            <SectionCard
              title="Permission History"
              icon={History}
              actions={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setHistoryOpen((o) => !o)}
                  className="h-7 px-2 text-xs"
                >
                  {historyOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  {data.history.length} {data.history.length === 1 ? 'event' : 'events'}
                </Button>
              }
            >
              {historyOpen ? (
                <div className="space-y-2 max-h-[300px] overflow-y-auto">
                  {data.history.map((entry, i) => (
                    <div
                      key={`hist-${entry.timestamp}-${i}`}
                      className="flex items-start gap-3 rounded-md border border-hairline bg-card p-2.5 text-xs"
                    >
                      <div className="flex flex-col items-center pt-0.5 shrink-0">
                        <div
                          className={cn(
                            'h-2 w-2 rounded-full',
                            entry.changes.some((c) => c.to) ? 'bg-success' : 'bg-destructive',
                          )}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="tabular-nums text-muted-foreground">{formatDate(entry.timestamp)}</span>
                          <Badge
                            variant={entry.changes.some((c) => c.to) ? 'success' : 'destructive'}
                            className="text-[9px]"
                          >
                            {entry.summary}
                          </Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {entry.changes.map((ch, j) => (
                            <span
                              key={j}
                              className="inline-flex items-center gap-1 rounded border border-hairline px-1.5 py-0.5 text-[10px]"
                            >
                              <span className="text-muted-foreground">{getPermLabel(ch.permission)}</span>
                              <span className={cn('font-medium', ch.to ? 'text-success' : 'text-destructive')}>
                                {ch.from ? 'granted' : 'denied'} → {ch.to ? 'granted' : 'denied'}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {data.history.length} change {data.history.length === 1 ? 'event' : 'events'} recorded. Click to
                  expand.
                </p>
              )}
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
