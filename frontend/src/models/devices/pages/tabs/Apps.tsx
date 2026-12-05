import { useState, useCallback, useEffect, useMemo, useRef, memo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { clientsApi } from '@/models/devices/api';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, AppEntry } from '@/shared/types';
import { DevicePageHeader, EmptyState, ErrorAlert, LoadingSkeleton } from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/search-input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/toast-store';
import {
  Smartphone,
  MoreVertical,
  Trash2,
  Play,
  Copy,
  Settings,
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  CheckSquare,
  Shield,
  Square,
  Eraser,
  Trash,
} from 'lucide-react';
import { cn, formatBytes, safeNum, timeAgo } from '@/shared/utils';
import { AuthImage } from '@/components/AuthMedia';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useAutoFetch } from '@/hooks/useAutoFetch';

interface AppsPayload {
  action: string;
  apps?: AppEntry[];
  packageName?: string;
  uninstalled?: boolean;
  opened?: boolean;
  success?: boolean;
  error?: string;
  originalAction?: string;
  fileId?: number;
  transferId?: number;
  requested?: string[];
  granted?: string[];
  stopped?: boolean;
  cleared?: boolean;
  replacing?: boolean;
}

const moduleIconCache = new Map<string, Map<string, number>>();
const MODULE_ICON_CACHE_CAP = 50;

function getIconCacheFor(clientId: string): Map<string, number> {
  if (moduleIconCache.has(clientId)) {
    const value = moduleIconCache.get(clientId)!;
    moduleIconCache.delete(clientId);
    moduleIconCache.set(clientId, value);
    return value;
  }
  const fresh = new Map<string, number>();
  moduleIconCache.set(clientId, fresh);

  while (moduleIconCache.size > MODULE_ICON_CACHE_CAP) {
    const oldestKey = moduleIconCache.keys().next().value;
    if (oldestKey === undefined) break;
    moduleIconCache.delete(oldestKey);
  }
  return fresh;
}

type FilterKey = 'all' | 'user' | 'system' | 'enabled' | 'disabled';
type SortKey = 'name' | 'size' | 'date';

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'user', label: 'User' },
  { value: 'system', label: 'System' },
  { value: 'enabled', label: 'Enabled' },
  { value: 'disabled', label: 'Disabled' },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Size' },
  { value: 'date', label: 'Install Date' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function formatDate(ts: number | undefined): string {
  if (!ts) return '-';
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const PAGE_SIZE = 50;

export default function AppsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'none' | 'uninstall' | 'permissions' | 'bulkUninstall'>('none');
  const [selected, setSelected] = useState<AppEntry | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState(false);
  const [permissionsData, setPermissionsData] = useState<{
    packageName: string;
    requested: string[];
    granted: string[];
  } | null>(null);

  const getIconCache = useCallback(() => getIconCacheFor(clientId), [clientId]);
  const [iconCache, setIconCache] = useState<Map<string, number>>(() => getIconCache());
  const requestedIcons = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      moduleIconCache.delete(clientId);
    };
  }, [clientId]);

  const {
    data: apps,
    loading,
    error,
    refresh,
    lastUpdated,
    send,
    commandStatus,
    commandSummary,
    clearData,
  } = useDeviceData<AppEntry[], AppsPayload>({
    clientId,
    page: 'apps',
    eventName: 'client:apps',
    extractSnapshot: (d) => {
      const icons = (d as Record<string, unknown>).icons as Record<string, number> | undefined;
      if (icons) {
        const moduleMap = getIconCache();
        for (const [pkg, id] of Object.entries(icons)) moduleMap.set(pkg, id);
      }
      return Array.isArray(d.list) ? d.list : [];
    },
    initialValue: [],
    skipRefreshOnActions: new Set([
      'list',
      'uninstall',
      'open',
      'details',
      'icon',
      'icon_end',
      'error',
      'permissions',
      'force_stop',
      'clear_cache',
      'clear_data',
      'installed',
      'removed',
      'changed',
    ]),
    reducer: (s, p) => {
      if (p.action === 'list' && p.apps) {
        return p.apps;
      }
      if (p.action === 'uninstall' && p.success && p.packageName) {
        return s.filter((a) => a.packageName !== p.packageName);
      }

      if (p.action === 'removed' && p.packageName) {
        return s.filter((a) => a.packageName !== p.packageName);
      }
      if (p.action === 'installed' && p.packageName) {
        return s;
      }
      return s;
    },
  });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:apps',
      (cid: string, p: AppsPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const msg =
            p.error ||
            (p.originalAction === 'uninstall'
              ? 'Uninstall failed on device'
              : p.originalAction === 'open'
                ? 'Failed to open app on device'
                : p.originalAction === 'details'
                  ? 'Failed to open app details on device'
                  : p.originalAction === 'icon'
                    ? 'Failed to get app icon'
                    : p.originalAction === 'force_stop'
                      ? 'Force stop failed (requires privileged permission)'
                      : p.originalAction === 'clear_cache'
                        ? 'Clear cache failed'
                        : p.originalAction === 'clear_data'
                          ? 'Clear data failed (requires privileged permission)'
                          : 'Apps command failed');
          toast.error(msg);
        }
        if (p.action === 'uninstall') {
          if (p.success) toast.success('Uninstall started', p.packageName);
          else toast.error('Failed to uninstall', p.packageName);
        }
        if (p.action === 'open') {
          if (p.success) toast.success('App launched', p.packageName);
          else toast.error('Failed to open', p.packageName);
        }
        if (p.action === 'details') {
          if (p.success) toast.success('App details opened', p.packageName);
          else toast.error('Failed to open details', p.packageName);
        }
        if (p.action === 'force_stop') {
          if (p.success) toast.success('App force-stopped', p.packageName);
          else toast.error('Force stop failed', p.packageName);
        }
        if (p.action === 'clear_cache') {
          if (p.success) toast.success('Cache cleared', p.packageName);
          else toast.error('Failed to clear cache', p.packageName);
        }
        if (p.action === 'clear_data') {
          if (p.success) toast.success('App data cleared', p.packageName);
          else toast.error('Failed to clear data', p.packageName);
        }
        if (p.action === 'permissions' && p.packageName) {
          setPermissionsData({ packageName: p.packageName, requested: p.requested ?? [], granted: p.granted ?? [] });
          setModal('permissions');
        }
        if (p.action === 'installed' && p.packageName) {
          toast.info(`App installed: ${p.packageName}`);
        }
        if (p.action === 'removed' && p.packageName) {
          toast.info(`App removed: ${p.packageName}`);
        }
        if (p.action === 'icon_end' && p.fileId && p.packageName) {
          setIconCache((prev) => {
            const n = new Map(prev);
            n.set(p.packageName!, p.fileId!);

            getIconCache().set(p.packageName!, p.fileId!);
            return n;
          });
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId, getIconCache]);

  const fetchApps = useCallback(async () => {
    try {
      await send('apps', 'list', { system: true });
    } catch {}
  }, [send]);

  const handleRefresh = useCallback(async () => {
    await refresh();
    if (online) await fetchApps();
  }, [refresh, fetchApps, online]);

  useAutoFetch({ hasData: apps.length > 0, commandStatus, fetchFn: fetchApps });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchApps();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchApps]);

  useRefreshShortcut(fetchApps);

  const deferredSearch = useDebouncedValue(search, 250);

  const filtered = useMemo(() => {
    let list = apps;
    if (filter === 'user') list = list.filter((a) => !a.isSystem);
    else if (filter === 'system') list = list.filter((a) => a.isSystem);
    else if (filter === 'enabled') list = list.filter((a) => a.enabled !== false);
    else if (filter === 'disabled') list = list.filter((a) => a.enabled === false);
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter((a) => a.name.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q));
    }
    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'size') cmp = (a.size || 0) - (b.size || 0);
      else if (sortKey === 'date') cmp = (a.firstInstallTime || 0) - (b.firstInstallTime || 0);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [apps, filter, deferredSearch, sortKey, sortDir]);

  const visible = useMemo(() => filtered.slice(0, page * PAGE_SIZE), [filtered, page]);
  const hasMore = visible.length < filtered.length;

  const uninstallApp = useCallback(async () => {
    if (!selected) return;
    try {
      await send('apps', 'uninstall', { packageName: selected.packageName });
    } catch {}
    setModal('none');
    setSelected(null);
  }, [send, selected]);

  const openApp = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'open', { packageName });
      } catch {}
    },
    [send],
  );

  const openDetails = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'details', { packageName });
      } catch {}
    },
    [send],
  );

  const forceStopApp = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'force_stop', { packageName });
      } catch {}
    },
    [send],
  );

  const clearCacheApp = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'clear_cache', { packageName });
      } catch {}
    },
    [send],
  );

  const clearDataApp = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'clear_data', { packageName });
      } catch {}
    },
    [send],
  );

  const getPermissions = useCallback(
    async (packageName: string) => {
      try {
        await send('apps', 'permissions', { packageName });
      } catch {}
    },
    [send],
  );

  const toggleSelect = useCallback((pkg: string) => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (n.has(pkg)) n.delete(pkg);
      else n.add(pkg);
      return n;
    });
  }, []);
  const selectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      for (const a of visible) n.add(a.packageName);
      return n;
    });
  }, [visible]);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const [bulkSending, setBulkSending] = useState(false);
  const bulkUninstall = useCallback(async () => {
    if (bulkSending) return;
    setBulkSending(true);

    let succeeded = 0;
    let failed = 0;
    for (const pkg of selectedIds) {
      try {
        await send('apps', 'uninstall', { packageName: pkg });
        succeeded++;
      } catch {
        failed++;
      }
    }
    if (failed === 0) {
      toast.success(`Uninstall started for ${succeeded} app${succeeded === 1 ? '' : 's'}`);
    } else if (succeeded === 0) {
      toast.error('Uninstall failed', `Couldn't start any of the ${failed} uninstalls.`);
    } else {
      toast.warning('Partial uninstall', `${succeeded} started, ${failed} failed.`);
    }
    setBulkSending(false);
    setModal('none');
    setSelectedIds(new Set());
    setBulkMode(false);
  }, [send, selectedIds, bulkSending]);

  const copyPackage = useCallback((pkg: string) => {
    navigator.clipboard.writeText(pkg).catch(() => {});
    toast.success('Package name copied');
  }, []);

  const toggleSort = useCallback(
    (key: SortKey) => {
      setPage(1);
      if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortKey(key);
        setSortDir('asc');
      }
    },
    [sortKey],
  );

  const iconQueueRef = useRef<string[]>([]);
  const iconWorkersRef = useRef(0);

  const pumpIcons = useCallback(() => {
    while (iconWorkersRef.current < 3 && iconQueueRef.current.length > 0) {
      const pkg = iconQueueRef.current.shift();
      if (pkg === undefined) break;
      iconWorkersRef.current++;
      clientsApi
        .sendCommand(clientId, 'apps', 'icon', { packageName: pkg })
        .catch(() => requestedIcons.current.delete(pkg))
        .finally(() => {
          iconWorkersRef.current--;
          pumpIcons();
        });
    }
  }, [clientId]);

  useEffect(() => {
    if (!online) return;
    for (const app of visible) {
      if (iconCache.has(app.packageName) || requestedIcons.current.has(app.packageName)) continue;
      requestedIcons.current.add(app.packageName);
      iconQueueRef.current.push(app.packageName);
    }
    pumpIcons();
  }, [visible, online, clientId, iconCache, pumpIcons]);

  const dataActions = buildDataActions({ data: apps, exportPrefix: 'apps', onClear: clearData });

  const stats = useMemo(
    () => ({
      total: apps.length,
      user: apps.filter((a) => !a.isSystem).length,
      system: apps.filter((a) => a.isSystem).length,
      totalSize: apps.reduce((sum, a) => sum + (a.size || 0), 0),
    }),
    [apps],
  );

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  subtitleParts.push(`${stats.total} apps`);
  subtitleParts.push(`${stats.user} user`);
  subtitleParts.push(`${stats.system} system`);
  subtitleParts.push(formatBytes(stats.totalSize));
  if (filtered.length !== apps.length) subtitleParts.push(`${filtered.length} filtered`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Installed Apps"
        subtitle={subtitle}
        actions={[
          {
            label: bulkMode ? 'Exit Select' : 'Select',
            icon: CheckSquare,
            onClick: () => {
              setBulkMode((b) => !b);
              if (bulkMode) clearSelection();
            },
            disabled: apps.length === 0,
            variant: 'outline',
          },
          {
            label: 'Fetch',
            icon: Smartphone,
            onClick: fetchApps,
            disabled: commandStatus === 'sending',
            variant: 'outline',
          },
        ]}
        moreActions={<DataActionsMenu actions={dataActions} disabled={loading} />}
        refresh={handleRefresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {error && <ErrorAlert message={error} onRetry={handleRefresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={8} variant="cards" />
      ) : apps.length === 0 ? (
        <EmptyState
          icon={Smartphone}
          title="No apps data"
          description="Click Fetch to retrieve installed apps"
          action={{
            label: 'Fetch Apps',
            onClick: fetchApps,
            disabled: commandStatus === 'sending',
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchInput
              placeholder="Search by name or package..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearch('');
                setPage(1);
              }}
              containerClassName="flex-1 min-w-[200px]"
              className="h-8 text-xs"
            />
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Sort</span>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => toggleSort(opt.value)}
                  className={cn(
                    'flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-medium transition-all duration-150 active:scale-95',
                    sortKey === opt.value
                      ? 'bg-primary/10 text-primary shadow-elevation-1'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {opt.label}
                  {sortKey === opt.value &&
                    (sortDir === 'asc' ? (
                      <ArrowUpNarrowWide className="h-3 w-3" />
                    ) : (
                      <ArrowDownNarrowWide className="h-3 w-3" />
                    ))}
                </button>
              ))}
            </div>
          </div>

          <Tabs className="overflow-x-auto">
            <TabsList variant="pill">
              {FILTER_OPTIONS.map((opt) => {
                const count =
                  opt.value === 'all'
                    ? stats.total
                    : opt.value === 'user'
                      ? stats.user
                      : opt.value === 'system'
                        ? stats.system
                        : opt.value === 'enabled'
                          ? apps.filter((a) => a.enabled !== false).length
                          : apps.filter((a) => a.enabled === false).length;
                return (
                  <TabsTrigger
                    key={opt.value}
                    variant="pill"
                    active={filter === opt.value}
                    onClick={() => {
                      setFilter(opt.value);
                      setPage(1);
                    }}
                  >
                    {opt.label}
                    {count > 0 ? ` (${count})` : ''}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          {bulkMode && (
            <div className="flex items-center gap-2 p-2 rounded-md border border-primary/30 bg-primary/5 animate-in-fast">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={selectAllVisible}
                disabled={visible.length === 0}
              >
                <CheckSquare className="h-3 w-3" /> Select All Visible
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={clearSelection}
                disabled={selectedIds.size === 0}
              >
                Clear
              </Button>
              <span className="text-xs text-muted-foreground ml-auto tabular-nums">{selectedIds.size} selected</span>
              <Button
                variant="destructive"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setModal('bulkUninstall')}
                disabled={selectedIds.size === 0 || !online}
              >
                <Trash2 className="h-3 w-3" /> Uninstall Selected
              </Button>
            </div>
          )}

          {visible.length === 0 ? (
            <EmptyState icon={Smartphone} title="No apps match this filter" />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 stagger">
              {visible.map((app) => (
                <AppRow
                  key={app.packageName}
                  app={app}
                  clientId={clientId}
                  iconFileId={iconCache.get(app.packageName)}
                  online={online}
                  bulkMode={bulkMode}
                  selected={selectedIds.has(app.packageName)}
                  onToggleSelect={toggleSelect}
                  onOpen={openApp}
                  onDetails={openDetails}
                  onCopyPackage={copyPackage}
                  onUninstall={(a) => {
                    setSelected(a);
                    setModal('uninstall');
                  }}
                  onToggleUninstall={(a) => {
                    setSelected(a);
                    setModal('uninstall');
                  }}
                  onForceStop={forceStopApp}
                  onClearCache={clearCacheApp}
                  onClearData={clearDataApp}
                  onPermissions={getPermissions}
                />
              ))}
            </div>
          )}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button variant="outline" size="sm" onClick={() => setPage((p) => p + 1)}>
                Load More ({filtered.length - visible.length} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog
        open={modal === 'uninstall'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setSelected(null);
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Uninstall {selected?.name}?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Starts the uninstall, the user may have to confirm on the device.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setSelected(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={uninstallApp}>
              <Trash2 className="h-3.5 w-3.5" /> Uninstall
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog
        open={modal === 'bulkUninstall'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" /> Uninstall {selectedIds.size} apps?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will start the uninstall process for{' '}
              <span className="font-medium text-foreground">
                {selectedIds.size} app{selectedIds.size === 1 ? '' : 's'}
              </span>{' '}
              on the device, each one may need a tap to confirm.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={bulkUninstall}
              disabled={bulkSending}
              loading={bulkSending}
            >
              <Trash2 className="h-3.5 w-3.5" /> Uninstall All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog
        open={modal === 'permissions'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setPermissionsData(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" /> Permissions: {permissionsData?.packageName}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3 max-h-[60vh] overflow-y-auto">
            {permissionsData && (
              <>
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Granted ({permissionsData.granted.length})
                  </div>
                  {permissionsData.granted.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No permissions granted.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {permissionsData.granted.map((p) => (
                        <Badge key={p} variant="success" className="text-[9px] font-mono">
                          {p.replace('android.permission.', '')}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Requested but not granted (
                    {permissionsData.requested.filter((p) => !permissionsData.granted.includes(p)).length})
                  </div>
                  {permissionsData.requested.filter((p) => !permissionsData.granted.includes(p)).length === 0 ? (
                    <p className="text-xs text-muted-foreground">All requested permissions are granted.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {permissionsData.requested
                        .filter((p) => !permissionsData.granted.includes(p))
                        .map((p) => (
                          <Badge key={p} variant="outline" className="text-[9px] font-mono">
                            {p.replace('android.permission.', '')}
                          </Badge>
                        ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setPermissionsData(null);
              }}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface AppRowProps {
  app: AppEntry;
  clientId: string;
  iconFileId: number | undefined;
  online: boolean;
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (pkg: string) => void;
  onOpen: (pkg: string) => void;
  onDetails: (pkg: string) => void;
  onCopyPackage: (pkg: string) => void;
  onUninstall: (app: AppEntry) => void;
  onToggleUninstall: (app: AppEntry) => void;
  onForceStop: (pkg: string) => void;
  onClearCache: (pkg: string) => void;
  onClearData: (pkg: string) => void;
  onPermissions: (pkg: string) => void;
}

export const AppRow = memo(function AppRow({
  app,
  clientId,
  iconFileId,
  online,
  bulkMode = false,
  selected = false,
  onToggleSelect,
  onOpen,
  onDetails,
  onCopyPackage,
  onUninstall,
  onToggleUninstall,
  onForceStop,
  onClearCache,
  onClearData,
  onPermissions,
}: AppRowProps) {
  return (
    <Card
      variant="interactive"
      className={cn('p-3 flex flex-col gap-2.5', selected && 'border-primary/50 bg-primary/5')}
    >
      <div className="flex items-start gap-2.5">
        {bulkMode && (
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect?.(app.packageName)}
            className="shrink-0 mt-1"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        )}
        <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 overflow-hidden">
          {iconFileId ? (
            <AuthImage
              src={`/api/files/downloads/${clientId}/${iconFileId}`}
              alt={app.name}
              className="h-10 w-10 rounded-lg object-cover"
            />
          ) : (
            <span className="text-primary font-medium text-sm">{getInitials(app.name)}</span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate block">{app.name || 'Unknown'}</span>
          <div className="text-[10px] text-muted-foreground truncate font-mono">{app.packageName}</div>
          <div className="flex items-center gap-1 mt-1 flex-wrap">
            {app.isSystem && (
              <Badge variant="outline" className="text-[9px]">
                System
              </Badge>
            )}
            {app.enabled === false && (
              <Badge variant="destructive" className="text-[9px]">
                Disabled
              </Badge>
            )}
            {app.versionName && (
              <span
                className="text-[10px] text-muted-foreground/70 tabular-nums"
                title={app.versionCode ? `versionCode: ${app.versionCode}` : undefined}
              >
                v{app.versionName}
              </span>
            )}
            {app.size ? (
              <span className="text-[10px] text-muted-foreground/70 tabular-nums">
                {formatBytes(safeNum(app.size, 0))}
              </span>
            ) : null}
            {app.firstInstallTime ? (
              <span
                className="text-[10px] text-muted-foreground/70 hidden lg:inline"
                title={app.lastUpdateTime ? `Updated: ${formatDate(app.lastUpdateTime)}` : undefined}
              >
                {formatDate(app.firstInstallTime)}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
        <div className="flex items-center gap-1.5 min-w-0">
          <Switch
            checked
            onCheckedChange={(c) => {
              if (!c) {
                onToggleUninstall(app);
              }
            }}
            disabled={!online || bulkMode}
            size="sm"
            data-tooltip="Toggle to uninstall"
          />
          <span className="text-[10px] text-muted-foreground truncate">Installed</span>
        </div>
        {!bulkMode && (
          <DropdownMenu
            align="end"
            trigger={
              <Button variant="ghost" size="icon-sm" disabled={!online} data-tooltip="More actions">
                <MoreVertical className="h-4 w-4" />
              </Button>
            }
          >
            <DropdownMenuItem icon={Play} onClick={() => onOpen(app.packageName)}>
              Open
            </DropdownMenuItem>
            <DropdownMenuItem icon={Settings} onClick={() => onDetails(app.packageName)}>
              App Details
            </DropdownMenuItem>
            <DropdownMenuItem icon={Shield} onClick={() => onPermissions(app.packageName)}>
              Permissions
            </DropdownMenuItem>
            <DropdownMenuItem icon={Copy} onClick={() => onCopyPackage(app.packageName)}>
              Copy Package
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem icon={Square} onClick={() => onForceStop(app.packageName)}>
              Force Stop
            </DropdownMenuItem>
            <DropdownMenuItem icon={Eraser} onClick={() => onClearCache(app.packageName)}>
              Clear Cache
            </DropdownMenuItem>
            <DropdownMenuItem icon={Trash} onClick={() => onClearData(app.packageName)}>
              Clear Data
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive icon={Trash2} onClick={() => onUninstall(app)}>
              Uninstall
            </DropdownMenuItem>
          </DropdownMenu>
        )}
      </div>
    </Card>
  );
});
