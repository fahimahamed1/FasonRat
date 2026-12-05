import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDevicesStore } from '@/models/devices/store';
import { useAuthStore } from '@/store/auth';
import { useVisiblePolling } from '@/hooks/useVisiblePolling';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SearchInput } from '@/components/ui/search-input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Smartphone,
  Trash2,
  RefreshCw,
  ChevronRight,
  MapPin,
  Clock,
  UserPlus,
  UserMinus,
  AlertCircle,
  LayoutGrid,
  List as ListIcon,
} from 'lucide-react';
import { clientsApi } from '@/models/devices/api';
import { usersApi } from '@/models/users/api';
import type { UserItem } from '@/shared/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { getCountryFlag, formatDate } from '@/shared/utils';
import { cn } from '@/shared/utils';

export default function DevicesPage() {
  const {
    onlineClients,
    offlineClients,
    isLoading,
    error: storeLoadError,
    fetchDashboard,
    deleteDevice,
  } = useDevicesStore();
  const { hasPermission } = useAuthStore();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'online' | 'offline' | 'all'>('all');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [assignDialog, setAssignDialog] = useState<{ clientId: string; currentOwnerId: string | null } | null>(null);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useVisiblePolling(() => fetchDashboard(true), 30000, [fetchDashboard]);

  useEffect(() => {
    if (!hasPermission('users:manage')) return;
    let cancelled = false;
    usersApi
      .getAll()
      .then((res) => {
        if (cancelled) return;
        if (res.data.success) setUsers(res.data.data.filter((u: UserItem) => u.role === 'user'));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasPermission]);

  const [assignError, setAssignError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: 'Delete Device',
      description: 'This removes the device and all of its data. No undo.',
      confirmLabel: 'Delete',
      variant: 'destructive',
    });
    if (!ok) return;
    setDeleting(id);
    setActionError(null);
    const success = await deleteDevice(id);
    if (!success) {
      setActionError('Delete failed. Device may already be removed.');
    }
    setDeleting(null);
  };

  const openAssignDialog = async (clientId: string, currentOwnerId: string | null, e: React.MouseEvent) => {
    e.stopPropagation();
    setAssignError(null);
    try {
      const res = await usersApi.getAll();
      if (res.data.success) {
        setUsers(res.data.data.filter((u: UserItem) => u.role === 'user'));
        setSelectedUserId(currentOwnerId || '');
        setAssignDialog({ clientId, currentOwnerId });
      }
    } catch {}
  };

  const handleAssign = async () => {
    if (!assignDialog || !selectedUserId) return;
    setAssigning(true);
    setAssignError(null);
    try {
      await clientsApi.assign(assignDialog.clientId, selectedUserId);
      setAssignDialog(null);
      fetchDashboard();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      setAssignError(e?.response?.data?.error || 'Failed to assign device');
    }
    setAssigning(false);
  };

  const handleUnassign = async (clientId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError(null);
    try {
      await clientsApi.unassign(clientId);
      fetchDashboard();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      setActionError(e?.response?.data?.error || 'Failed to unassign device');
    }
  };

  const getOwnerName = (ownerId: string | null) => {
    if (!ownerId) return null;
    const u = users.find((u) => u.id === ownerId);
    return u ? u.username : null;
  };

  const allDevices = [...onlineClients, ...offlineClients];

  const filteredDevices = allDevices.filter((d) => {
    if (search) {
      const q = search.toLowerCase();
      return (
        d.id.toLowerCase().includes(q) ||
        (d.deviceModel || '').toLowerCase().includes(q) ||
        (d.deviceBrand || '').toLowerCase().includes(q) ||
        (d.ip || '').toLowerCase().includes(q) ||
        (d.city || '').toLowerCase().includes(q) ||
        (d.country || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const displayedDevices = filteredDevices.filter((d) => {
    if (tab === 'online') return d.online;
    if (tab === 'offline') return !d.online;
    return true;
  });

  const tabs = [
    { key: 'all' as const, label: 'All', count: allDevices.length },
    { key: 'online' as const, label: 'Online', count: onlineClients.length },
    { key: 'offline' as const, label: 'Offline', count: offlineClients.length },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <Smartphone className="relative h-4.5 w-4.5 text-primary" />
            </div>
            Devices
          </h1>
          <p className="text-sm text-muted-foreground">View and manage all connected devices.</p>
        </div>
        <Button
          onClick={() => fetchDashboard()}
          variant="outline"
          disabled={isLoading}
          loading={isLoading}
          className="self-start"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {(storeLoadError || actionError) && (
        <div
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
          role="alert"
          aria-live="assertive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{actionError || storeLoadError}</span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setActionError(null);
              fetchDashboard();
            }}
          >
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs>
          <TabsList>
            {tabs.map((t) => (
              <TabsTrigger key={t.key} active={tab === t.key} onClick={() => setTab(t.key)}>
                {t.label}
                <span className={cn('ml-1.5 text-[10px]', tab === t.key ? 'text-primary' : 'text-muted-foreground')}>
                  {t.count}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <SearchInput
            placeholder="Search devices..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            containerClassName="flex-1 sm:w-64 sm:flex-none"
          />
          <div
            className="flex items-center gap-0.5 rounded-md border border-hairline bg-card p-0.5 shadow-elevation-1"
            role="group"
            aria-label="View mode"
          >
            <button
              onClick={() => setView('list')}
              data-tooltip="List view"
              aria-label="List view"
              aria-pressed={view === 'list'}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95',
                view === 'list'
                  ? 'bg-accent text-foreground shadow-elevation-1'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
              )}
            >
              <ListIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              onClick={() => setView('grid')}
              data-tooltip="Grid view"
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95',
                view === 'grid'
                  ? 'bg-accent text-foreground shadow-elevation-1'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {displayedDevices.length === 0 ? (
        <Card>
          <EmptyState
            icon={Smartphone}
            title={search ? 'No matching devices' : 'No devices yet'}
            description={
              search ? 'Try a different search term.' : 'Build and install an APK to connect your first device.'
            }
            action={search ? undefined : { label: 'Open Builder', onClick: () => navigate('/builder') }}
            size="lg"
          />
        </Card>
      ) : view === 'list' ? (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Device</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>IP Address</TableHead>
                  <TableHead>Last Seen</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedDevices.map((client) => (
                  <TableRow
                    key={client.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/device/${client.id}/info`)}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10"
                          aria-hidden="true"
                        >
                          <Smartphone className="h-4 w-4 text-primary" />
                          <span
                            className={cn(
                              'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card',
                              client.online ? 'bg-success' : 'bg-muted-foreground/50',
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{client.deviceModel || 'Unknown'}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {client.deviceBrand} {client.deviceVersion}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-sm">
                        <span>{getCountryFlag(client.country)}</span>
                        <span className="truncate">{client.city || client.country || 'Unknown'}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{client.ip}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDate(client.lastSeen)}</TableCell>
                    <TableCell>
                      {client.online ? (
                        <Badge variant="success" dot>
                          Online
                        </Badge>
                      ) : (
                        <Badge variant="offline" dot>
                          Offline
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-0.5">
                        {hasPermission('users:manage') &&
                          (client.ownerId ? (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(e) => handleUnassign(client.id, e)}
                              data-tooltip={`Assigned to ${getOwnerName(client.ownerId) || 'user'}. Click to unassign`}
                            >
                              <UserMinus className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(e) => openAssignDialog(client.id, client.ownerId, e)}
                              data-tooltip="Assign to user"
                            >
                              <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          ))}
                        {hasPermission('device:delete') && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={(e) => handleDelete(client.id, e)}
                            disabled={deleting === client.id}
                            data-tooltip="Delete device"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/device/${client.id}/info`);
                          }}
                          data-tooltip="Open"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 md:hidden stagger">
            {displayedDevices.map((client) => (
              <Card
                key={client.id}
                variant="interactive"
                onClick={() => navigate(`/device/${client.id}/info`)}
                aria-label={`Open ${client.deviceModel || 'device'}${client.deviceBrand ? ` ${client.deviceBrand}` : ''}`}
                className="p-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10"
                    aria-hidden="true"
                  >
                    <Smartphone className="h-5 w-5 text-primary" />
                    <span
                      className={cn(
                        'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card',
                        client.online ? 'bg-success' : 'bg-muted-foreground/50',
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{client.deviceModel || 'Unknown'}</p>
                      {client.online ? (
                        <Badge variant="success" dot className="text-[9px]">
                          Online
                        </Badge>
                      ) : (
                        <Badge variant="offline" dot className="text-[9px]">
                          Offline
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {client.deviceBrand} {client.deviceVersion}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-0.5">
                        <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                        {getCountryFlag(client.country)} {client.city || client.country || 'Unknown'}
                      </span>
                      <span className="flex items-center gap-0.5">
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                        {formatDate(client.lastSeen)}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 stagger">
          {displayedDevices.map((client) => (
            <Card
              key={client.id}
              variant="interactive"
              onClick={() => navigate(`/device/${client.id}/info`)}
              aria-label={`Open ${client.deviceModel || 'device'}${client.deviceBrand ? ` ${client.deviceBrand}` : ''}`}
              className="p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10"
                  aria-hidden="true"
                >
                  <Smartphone className="h-5 w-5 text-primary" />
                  <span
                    className={cn(
                      'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card',
                      client.online ? 'bg-success' : 'bg-muted-foreground/50',
                    )}
                  />
                </div>
                {client.online ? (
                  <Badge variant="success" dot>
                    Online
                  </Badge>
                ) : (
                  <Badge variant="offline" dot>
                    Offline
                  </Badge>
                )}
              </div>
              <p className="mt-3 truncate text-sm font-medium">{client.deviceModel || 'Unknown'}</p>
              <p className="truncate text-xs text-muted-foreground">
                {client.deviceBrand} {client.deviceVersion}
              </p>
              <div className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
                <p className="flex items-center gap-1">
                  <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {getCountryFlag(client.country)} {client.city || client.country || 'Unknown'}
                  </span>
                </p>
                <p className="flex items-center gap-1 font-mono">
                  <span className="h-1 w-1 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                  {client.ip}
                </p>
                <p className="flex items-center gap-1">
                  <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  {formatDate(client.lastSeen)}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={!!assignDialog}
        onOpenChange={(o) => {
          if (!o) setAssignDialog(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              Assign Device
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Pick who gets this device. Only they can see and manage it.
            </p>
            {assignError && (
              <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive animate-in-fast">
                {assignError}
              </div>
            )}
            <div className="mt-3">
              <Select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                options={users.map((u) => ({ value: u.id, label: `${u.username} (${u.email})` }))}
                placeholder="Select a user..."
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAssignDialog(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAssign} disabled={!selectedUserId || assigning} loading={assigning}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
