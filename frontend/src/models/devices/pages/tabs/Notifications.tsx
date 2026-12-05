import { useState, useCallback, useEffect, useMemo, useRef, memo, useDeferredValue } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import type { DeviceOutletContext, NotificationEntry, NotificationAction, NotificationStatus } from '@/shared/types';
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
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast-store';
import {
  Bell,
  Pin,
  Search,
  MoreVertical,
  Trash2,
  BellRing,
  RefreshCw,
  Send,
  Copy,
  Check,
  CheckSquare,
} from 'lucide-react';
import { cn, formatDate, timeAgo } from '@/shared/utils';

interface NotifPayload {
  action: string;
  notifications?: NotificationEntry[];
  enabled?: boolean;
  connected?: boolean;
  timestamp?: string;
  id?: string | number;
  packageName?: string;
  appName?: string;
  title?: string;
  content?: string;
  postTime?: number;
  tag?: string;
  ongoing?: boolean;
  clearable?: boolean;
  category?: string;
  initial?: boolean;
  cleared?: boolean;
  success?: boolean;
  requested?: boolean;
  sent?: boolean;
  replied?: boolean;
  actions?: NotificationAction[];
  error?: string;
  originalAction?: string;
  [key: string]: unknown;
}

interface NotifState {
  list: NotificationEntry[];
  status: NotificationStatus | null;
}

const PAGE_SIZE = 50;

const notifKey = (n: { packageName?: string; id?: string | number; tag?: string }) =>
  `${n.packageName ?? ''}|${n.id ?? ''}|${n.tag ?? ''}`;
const byPostTimeDesc = (a: NotificationEntry, b: NotificationEntry) => (b.postTime ?? 0) - (a.postTime ?? 0);

function AppBadge({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
      <span className="text-sm font-semibold text-primary">{initial}</span>
    </div>
  );
}

export default function NotificationsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [appFilter, setAppFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'time' | 'app' | 'ongoing'>('time');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'none' | 'clear' | 'clearAll' | 'send' | 'reply' | 'bulkClear'>('none');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState<NotificationEntry | null>(null);
  const [sendTitle, setSendTitle] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replyAction, setReplyAction] = useState<{
    packageName: string;
    id: number;
    tag: string;
    actionIndex: number;
    label: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary, clearData } = useDeviceData<
    NotifState,
    NotifPayload
  >({
    clientId,
    page: 'notifications',
    eventName: 'client:notifications',
    extractSnapshot: (d) => ({
      list: [...(Array.isArray(d.list) ? d.list : [])].sort(byPostTimeDesc),
      status: (d.status as NotificationStatus) || null,
    }),
    initialValue: { list: [], status: null },
    skipRefreshOnActions: new Set([
      'status',
      'request',
      'fetch',
      'clear',
      'send',
      'reply',
      'posted',
      'removed',
      'list',
      'error',
    ]),
    reducer: (s, p) => {
      if (p.action === 'list' && p.notifications) return { ...s, list: [...p.notifications].sort(byPostTimeDesc) };
      if (p.action === 'posted') {
        const entry = {
          appName: p.appName,
          title: p.title,
          content: p.content,
          postTime: p.postTime,
          id: p.id,
          tag: p.tag,
          packageName: p.packageName,
          ongoing: p.ongoing,
          clearable: p.clearable,
          category: p.category,
          initial: p.initial,
          timestamp: p.timestamp,

          ...(p.actions ? { actions: p.actions } : {}),
        } as NotificationEntry;
        return { ...s, list: [entry, ...s.list.filter((n) => notifKey(n) !== notifKey(entry))].slice(0, 500) };
      }
      if (p.action === 'removed' && p.id != null && p.packageName) {
        return {
          ...s,
          list: s.list.filter(
            (n) => !(String(n.id ?? '') === String(p.id ?? '') && (n.packageName ?? n.appName) === p.packageName),
          ),
        };
      }
      if (p.action === 'clear' && p.success) {
        if (p.packageName && p.id != null) {
          return {
            ...s,
            list: s.list.filter((n) => !(String(n.id ?? '') === String(p.id!) && n.packageName === p.packageName)),
          };
        }
        return { ...s, list: [] };
      }
      if (p.action === 'status' && (p.enabled !== undefined || p.connected !== undefined)) {
        return {
          ...s,
          status: {
            enabled: p.enabled ?? s.status?.enabled ?? false,
            connected: p.connected ?? s.status?.connected ?? false,
            timestamp: p.timestamp,
          },
        };
      }
      return s;
    },
  });

  const requestAccess = useCallback(async () => {
    try {
      await send('notifications', 'request');
    } catch {}
  }, [send]);

  const checkStatus = useCallback(async () => {
    try {
      await send('notifications', 'status');
    } catch {}
  }, [send]);

  const fetchActive = useCallback(async () => {
    try {
      await send('notifications', 'fetch');
    } catch {}
  }, [send]);

  const clearNotification = useCallback(async () => {
    if (!selected || !selected.packageName) {
      toast.error('Cannot clear, notification has no packageName');
      setModal('none');
      setSelected(null);
      return;
    }
    try {
      await send('notifications', 'clear', { packageName: selected.packageName, id: selected.id, tag: selected.tag });
    } catch {}
    setModal('none');
    setSelected(null);
  }, [send, selected]);

  const clearAll = useCallback(async () => {
    try {
      await send('notifications', 'clear', {});
    } catch {}
    setModal('none');
  }, [send]);

  const _toggleSelect = useCallback((key: string) => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }, []);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const bulkClear = useCallback(async () => {
    if (selectedIds.size === 0) return;

    const results = await Promise.allSettled(
      Array.from(selectedIds).map((key) => {
        const [packageName, idStr] = key.split('|');
        const id = Number(idStr);
        if (packageName && Number.isFinite(id)) {
          return send('notifications', 'clear', { packageName, id });
        }
        return Promise.resolve();
      }),
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    if (failed === 0) {
      toast.success(`Cleared ${succeeded} notification${succeeded === 1 ? '' : 's'}`);
    } else if (succeeded === 0) {
      toast.error('Clear failed', `Couldn't clear any of the ${failed} notifications.`);
    } else {
      toast.warning('Partial clear', `${succeeded} cleared, ${failed} failed.`);
    }
    setModal('none');
    setSelectedIds(new Set());
    setBulkMode(false);
  }, [send, selectedIds]);

  const sendNotification = useCallback(async () => {
    if (!sendTitle && !sendMessage) return;
    try {
      await send('notifications', 'send', { title: sendTitle, message: sendMessage });
      setModal('none');
      setSendTitle('');
      setSendMessage('');
    } catch {}
  }, [send, sendTitle, sendMessage]);

  const replyToNotification = useCallback(async () => {
    if (!replyAction || !replyText.trim()) return;
    try {
      await send('notifications', 'reply', {
        packageName: replyAction.packageName,
        id: replyAction.id,
        tag: replyAction.tag,
        actionIndex: replyAction.actionIndex,
        text: replyText.trim(),
      });
      setModal('none');
      setReplyText('');
      setReplyAction(null);
    } catch {}
  }, [send, replyAction, replyText]);

  const openReplyDialog = useCallback((notif: NotificationEntry, actionIndex: number, label: string) => {
    setReplyAction({
      packageName: notif.packageName || '',
      id: Number(notif.id ?? -1),
      tag: notif.tag || '',
      actionIndex,
      label,
    });
    setReplyText('');
    setModal('reply');
  }, []);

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

  useEffect(() => {
    if (!online) return;
    checkStatus();
  }, [online, checkStatus]);

  const lastAutoFetchRef = useRef(0);
  useEffect(() => {
    if (!online) return;
    if (
      data.status?.connected &&
      data.list.length === 0 &&
      commandStatus === 'idle' &&
      Date.now() - lastAutoFetchRef.current > 30_000
    ) {
      lastAutoFetchRef.current = Date.now();
      fetchActive();
    }
  }, [online, data.status?.connected, data.list.length, commandStatus, fetchActive]);

  useEffect(() => {
    lastAutoFetchRef.current = 0;
  }, [clientId]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        checkStatus();
        fetchActive();
      },
      clientId,
    );
    return unsub;
  }, [clientId, checkStatus, fetchActive]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:notifications',
      (cid: string, p: NotifPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const msg =
            p.error ||
            (p.originalAction === 'clear'
              ? 'Failed to clear notification on device'
              : p.originalAction === 'send'
                ? 'Failed to send notification on device'
                : p.originalAction === 'reply'
                  ? 'Failed to reply to notification on device'
                  : p.originalAction === 'fetch'
                    ? 'Failed to fetch notifications on device'
                    : 'Notification command failed');
          toast.error('Notification error', msg);
        }
        if (p.action === 'request') {
          toast.info('Notification access requested, check the device screen');
        }
        if (p.action === 'clear') {
          if (p.success) toast.success(p.packageName ? 'Notification cleared' : 'All notifications cleared');
          else toast.error('Failed to clear notification');
        }
        if (p.action === 'sent') {
          if (p.success) toast.success('Notification sent to device');
          else toast.error('Failed to send notification');
        }
        if (p.action === 'reply') {
          if (p.success) toast.success('Reply sent');
          else toast.error('Failed to reply to notification');
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useRefreshShortcut(fetchActive);

  const notifications = data.list;
  const notifStatus = data.status;

  const appNames = useMemo(() => {
    const set = new Set<string>();
    notifications.forEach((n) => {
      if (n.appName) set.add(n.appName);
    });
    return Array.from(set).sort();
  }, [notifications]);

  const appFilterOptions = useMemo(
    () => [{ value: 'all', label: 'All Apps' }, ...appNames.map((name) => ({ value: name, label: name }))],
    [appNames],
  );

  const filtered = useMemo(() => {
    let list = notifications;
    if (appFilter !== 'all') list = list.filter((n) => (n.appName || n.packageName) === appFilter);
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter(
        (n) =>
          (n.title || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q) ||
          (n.appName || '').toLowerCase().includes(q),
      );
    }
    return list;
  }, [notifications, appFilter, deferredSearch]);

  const sortedFiltered = useMemo(() => {
    if (sortBy === 'time') return filtered;
    const copy = [...filtered];
    if (sortBy === 'app') {
      copy.sort((a, b) => (a.appName || a.packageName || '').localeCompare(b.appName || b.packageName || ''));
    } else if (sortBy === 'ongoing') {
      copy.sort((a, b) => Number(!!b.ongoing) - Number(!!a.ongoing));
    }
    return copy;
  }, [filtered, sortBy]);

  const visible = useMemo(() => sortedFiltered.slice(0, page * PAGE_SIZE), [sortedFiltered, page]);
  const hasMore = visible.length < sortedFiltered.length;

  const groupedVisible = useMemo(() => {
    const map = new Map<string, NotificationEntry[]>();
    for (const n of visible) {
      const key = n.appName || n.packageName || 'Unknown';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(n);
    }
    return Array.from(map.entries());
  }, [visible]);

  const dataActions = buildDataActions({ data: notifications, exportPrefix: 'notifications', onClear: clearData });

  const statusBadge = notifStatus
    ? notifStatus.enabled && notifStatus.connected
      ? null
      : notifStatus.enabled
        ? { label: 'Disconnected', status: 'warning' as const }
        : { label: 'Disabled', status: 'danger' as const }
    : null;

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  if (statusBadge) subtitleParts.push(statusBadge.label);
  subtitleParts.push(`${notifications.length} notifications`);
  if (filtered.length !== notifications.length) subtitleParts.push(`${filtered.length} filtered`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');
  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Notifications"
        subtitle={subtitle}
        badge={notifStatus?.connected ? { label: 'Live', variant: 'live', dot: true } : undefined}
        actions={[
          {
            label: 'Send',
            icon: Send,
            onClick: () => {
              setSendTitle('');
              setSendMessage('');
              setModal('send');
            },
            disabled: !online,
            variant: 'outline',
          },
          {
            label: 'Fetch',
            icon: RefreshCw,
            onClick: fetchActive,
            disabled: !online || commandStatus === 'sending',
            variant: 'outline',
          },
          { label: 'Enable', icon: Bell, onClick: requestAccess, disabled: !online },
        ]}
        moreActions={<DataActionsMenu actions={dataActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {statusBadge && <StatusBadge label={statusBadge.label} status={statusBadge.status} />}
      {error && <ErrorAlert message={error} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={5} />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={notifStatus?.connected ? 'No notifications' : 'No notification access'}
          description={
            notifStatus?.connected
              ? 'No notifications right now, new ones show up here on their own.'
              : 'Hit Enable to request access, then Fetch to list what is live.'
          }
          action={
            notifStatus?.connected
              ? undefined
              : { label: 'Enable', onClick: requestAccess, disabled: !online, loading: commandStatus === 'sending' }
          }
        />
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchInput
              placeholder="Search by app, title, or content..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => {
                setSearch('');
                setPage(1);
              }}
              containerClassName="flex-1 min-w-[200px]"
              className="h-8 text-xs"
            />
            <Select
              value={appFilter}
              onChange={(e) => {
                setAppFilter(e.target.value);
                setPage(1);
              }}
              options={appFilterOptions}
              className="h-8 text-xs w-[180px]"
            />
            <Select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'time' | 'app' | 'ongoing');
                setPage(1);
              }}
              options={[
                { value: 'time', label: 'Sort: Time' },
                { value: 'app', label: 'Sort: App' },
                { value: 'ongoing', label: 'Sort: Ongoing' },
              ]}
              className="h-8 text-xs w-[130px]"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setBulkMode((b) => !b);
                if (bulkMode) clearSelection();
              }}
              disabled={notifications.length === 0}
              className="h-8"
            >
              <CheckSquare className="h-3.5 w-3.5" /> {bulkMode ? 'Exit' : 'Select'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setModal('clearAll')} disabled={!online} className="h-8">
              <Trash2 className="h-3.5 w-3.5" /> Clear All
            </Button>
          </div>

          {bulkMode && (
            <div className="flex items-center gap-2 p-2 rounded-md border border-primary/30 bg-primary/5">
              <span className="text-xs text-muted-foreground">{selectedIds.size} selected</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={clearSelection}
                disabled={selectedIds.size === 0}
              >
                Clear
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="h-7 text-xs ml-auto"
                onClick={() => setModal('bulkClear')}
                disabled={selectedIds.size === 0 || !online}
              >
                <Trash2 className="h-3 w-3" /> Clear Selected
              </Button>
            </div>
          )}

          {visible.length === 0 ? (
            <EmptyState icon={Search} title="No notifications match this filter" />
          ) : (
            <div className="space-y-3">
              {groupedVisible.map(([appName, items]) => (
                <SectionCard
                  key={appName}
                  title={appName}
                  icon={BellRing}
                  actions={
                    <Badge variant="secondary" className="text-[10px] tabular-nums">
                      {items.length}
                    </Badge>
                  }
                >
                  <div className="space-y-1.5">
                    {items.map((notif, i) => (
                      <NotificationRow
                        key={`${notif.packageName}-${notif.id}-${notif.timestamp || i}`}
                        notif={notif}
                        appName={appName}
                        index={i}
                        isLatest={!!notifStatus?.connected && i === 0 && notif.initial === true}
                        online={online}
                        copiedKey={copiedKey}
                        bulkMode={bulkMode}
                        isSelected={selectedIds.has(notifKey(notif))}
                        onToggleSelect={_toggleSelect}
                        onCopyText={copyText}
                        onReply={openReplyDialog}
                        onClear={(n) => {
                          setSelected(n);
                          setModal('clear');
                        }}
                      />
                    ))}
                  </div>
                </SectionCard>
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
        open={modal === 'clear'}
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
            <DialogTitle>Clear notification?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will dismiss "{selected?.title || 'this notification'}" on the device.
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
            <Button variant="destructive" size="sm" onClick={clearNotification}>
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'clearAll'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear all notifications?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will dismiss all{' '}
              <span className="font-medium text-foreground tabular-nums">{notifications.length}</span> notifications on
              the device.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={clearAll}>
              <Trash2 className="h-3.5 w-3.5" /> Clear All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'send'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setSendTitle('');
            setSendMessage('');
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-4 w-4" /> Send Notification
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-3">
              <Input
                placeholder="Title"
                value={sendTitle}
                onChange={(e) => setSendTitle(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && sendMessage) sendNotification();
                }}
              />
              <Input
                placeholder="Message"
                value={sendMessage}
                onChange={(e) => setSendMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && sendTitle) sendNotification();
                }}
              />
              <p className="text-xs text-muted-foreground">Shows this notification on the device screen.</p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setSendTitle('');
                setSendMessage('');
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={sendNotification}
              disabled={(!sendTitle && !sendMessage) || commandStatus === 'sending'}
            >
              <Send className="h-3.5 w-3.5" /> Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'reply'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setReplyText('');
            setReplyAction(null);
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-4 w-4" /> Reply to Notification
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Reply to <span className="font-medium">{replyAction?.label || 'notification'}</span> on the device.
              </p>
              <Textarea
                placeholder="Reply..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                className="min-h-[80px]"
                disabled={!online || commandStatus === 'sending'}
                autoFocus
              />
              <div className="text-[10px] text-muted-foreground text-right tabular-nums">{replyText.length} chars</div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setReplyText('');
                setReplyAction(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={replyToNotification}
              disabled={!replyText.trim() || !online || commandStatus === 'sending'}
            >
              <Send className="h-3.5 w-3.5" /> Send Reply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog
        open={modal === 'bulkClear'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" /> Clear {selectedIds.size} notifications?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will dismiss{' '}
              <span className="font-medium text-foreground">
                {selectedIds.size} notification{selectedIds.size === 1 ? '' : 's'}
              </span>{' '}
              on the device.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={bulkClear}>
              <Trash2 className="h-3.5 w-3.5" /> Clear All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface NotificationRowProps {
  notif: NotificationEntry;
  appName: string;
  index: number;
  isLatest: boolean;
  online: boolean;
  copiedKey: string | null;
  bulkMode: boolean;
  isSelected: boolean;
  onToggleSelect: (key: string) => void;
  onCopyText: (text: string, key: string, label: string) => void;
  onReply: (notif: NotificationEntry, actionIndex: number, label: string) => void;
  onClear: (notif: NotificationEntry) => void;
}

export const NotificationRow = memo(function NotificationRow({
  notif,
  appName,
  index,
  isLatest,
  online,
  copiedKey,
  bulkMode,
  isSelected,
  onToggleSelect,
  onCopyText,
  onReply,
  onClear,
}: NotificationRowProps) {
  const copyKey = `notif-${appName}-${index}`;
  return (
    <div
      className={cn(
        'group relative rounded-md border bg-card p-3 transition-colors hover:bg-accent/30',
        isLatest ? 'border-live/30' : 'border-hairline',
        bulkMode && isSelected && 'border-primary bg-primary/5',
      )}
    >
      <div className="flex items-start gap-3">
        {bulkMode && (
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => onToggleSelect(notifKey(notif))}
            aria-label={`Select notification: ${notif.title || 'Untitled'}`}
            className="mt-0.5 shrink-0"
          />
        )}
        <AppBadge name={appName} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium truncate">{notif.title || 'Untitled'}</span>
            {notif.ongoing && (
              <Badge variant="warning" className="text-[9px]" dot>
                <Pin className="h-2.5 w-2.5" />
                Ongoing
              </Badge>
            )}
            {!notif.clearable && (
              <Badge variant="destructive" className="text-[9px]">
                Fixed
              </Badge>
            )}
            {notif.category && (
              <Badge variant="outline" className="text-[9px]">
                {notif.category}
              </Badge>
            )}
            {notif.actions && notif.actions.some((a) => a.replyable) && (
              <Badge variant="live" className="text-[9px]">
                <Send className="h-2.5 w-2.5" />
                Replyable
              </Badge>
            )}
          </div>
          {notif.content && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2 break-words">{notif.content}</p>
          )}
          <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
            <span className="tabular-nums">{notif.timestamp ? formatDate(notif.timestamp) : ''}</span>
            {notif.packageName && (
              <>
                <span aria-hidden>·</span>
                <span className="font-mono truncate">{notif.packageName}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-muted-foreground whitespace-nowrap hidden sm:inline tabular-nums">
            {notif.timestamp ? timeAgo(new Date(notif.timestamp).getTime()) : ''}
          </span>
          <button
            onClick={() =>
              onCopyText(`${notif.title || ''}${notif.content ? '\n' + notif.content : ''}`, copyKey, 'Notification')
            }
            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
            data-tooltip="Copy text"
            aria-label={copiedKey === copyKey ? 'Copied' : 'Copy notification text'}
          >
            {copiedKey === copyKey ? (
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
            )}
          </button>
          <DropdownMenu
            align="end"
            trigger={
              <Button variant="ghost" size="icon-sm" disabled={!online} aria-label="More actions">
                <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            }
          >
            {notif.actions &&
              notif.actions.map((action, ai) =>
                action.replyable ? (
                  <DropdownMenuItem key={`reply-${ai}`} icon={Send} onClick={() => onReply(notif, ai, action.label)}>
                    Reply
                  </DropdownMenuItem>
                ) : null,
              )}
            <DropdownMenuItem destructive icon={Trash2} onClick={() => onClear(notif)}>
              Clear
            </DropdownMenuItem>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
});
