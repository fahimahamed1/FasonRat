import { useState, useCallback, useEffect, useMemo, memo } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, CallRecord } from '@/shared/types';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { DevicePageHeader, EmptyState, ErrorAlert, LoadingSkeleton } from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/search-input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMoreButton } from '@/components/ui/load-more-button';
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/toast-store';
import {
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  PhoneOff,
  MoreVertical,
  Trash2,
  Copy,
  MessageSquare,
  PhoneCall,
  XCircle,
  CheckSquare,
  FileText,
  BarChart3,
} from 'lucide-react';
import { cn, formatDate, safeNum, timeAgo, getCountryFlag } from '@/shared/utils';

interface CallsPayload {
  action: string;
  calls?: CallRecord[];
  call?: CallRecord;
  id?: number;
  deleted?: boolean;
  cleared?: boolean;
  deletedCount?: number;
  number?: string;
  dialed?: boolean;
  success?: boolean;
  error?: string;

  originalAction?: string;
}

type FilterKey = 'all' | 'incoming' | 'outgoing' | 'missed' | 'rejected';
type SortDir = 'asc' | 'desc';
type TimeFilter = 'today' | '7d' | '30d' | 'all';

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'incoming', label: 'Incoming' },
  { value: 'outgoing', label: 'Outgoing' },
  { value: 'missed', label: 'Missed' },
  { value: 'rejected', label: 'Rejected' },
];

const TIME_FILTER_OPTIONS: { value: TimeFilter; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'all', label: 'All time' },
];

const TYPE_CONFIG: Record<
  number,
  {
    icon: typeof Phone;
    label: string;
    color: string;
    filter: FilterKey;
    badge: 'success' | 'default' | 'destructive' | 'warning' | 'outline';
  }
> = {
  1: { icon: PhoneIncoming, label: 'Incoming', color: 'text-success', filter: 'incoming', badge: 'success' },
  2: { icon: PhoneOutgoing, label: 'Outgoing', color: 'text-primary', filter: 'outgoing', badge: 'default' },
  3: { icon: PhoneMissed, label: 'Missed', color: 'text-destructive', filter: 'missed', badge: 'destructive' },
  4: { icon: PhoneCall, label: 'Voicemail', color: 'text-primary', filter: 'all', badge: 'outline' },
  5: { icon: PhoneOff, label: 'Rejected', color: 'text-warning', filter: 'rejected', badge: 'warning' },
  6: { icon: PhoneOff, label: 'Blocked', color: 'text-muted-foreground', filter: 'rejected', badge: 'outline' },
};

function formatDuration(d: string | number | undefined): string {
  const sec = safeNum(d, 0);
  if (sec <= 0) return '-';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatTotalDuration(seconds: number): string {
  if (seconds <= 0) return '0m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

const PAGE_SIZE = 50;

export default function CallsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const deferredSearch = useDebouncedValue(search, 250);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'none' | 'delete' | 'dial' | 'clearAll' | 'bulkDelete'>('none');
  const [selected, setSelected] = useState<CallRecord | null>(null);
  const [dialNumber, setDialNumber] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkMode, setBulkMode] = useState(false);

  const {
    data: calls,
    loading,
    error,
    refresh,
    lastUpdated,
    clearData,
    send,
    commandStatus,
    commandSummary,
  } = useDeviceData<CallRecord[], CallsPayload>({
    clientId,
    page: 'calls',
    eventName: 'client:calls',
    extractSnapshot: (d) => (Array.isArray(d.list) ? d.list : []),
    initialValue: [],

    skipRefreshOnActions: new Set(['list', 'delete', 'dial', 'clear', 'error', 'new']),
    reducer: (s, p) => {
      if (p.action === 'list' && p.calls) return p.calls;
      if (p.action === 'new' && p.call) {
        if (p.call.id != null && s.some((c) => c.id === p.call!.id)) {
          return s.map((c) => (c.id === p.call!.id ? p.call! : c));
        }
        return [p.call, ...s].slice(0, 1000);
      }
      if (p.action === 'delete' && p.success && p.id != null) return s.filter((c) => c.id !== p.id);
      if (p.action === 'clear' && p.success) return [];
      return s;
    },
  });

  const fetchCalls = useCallback(async () => {
    try {
      await send('calls', 'list', { limit: 500 });
    } catch {}
  }, [send]);

  useAutoFetch({ hasData: calls.length > 0, commandStatus, fetchFn: fetchCalls });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchCalls();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchCalls]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:calls',
      (cid: string, p: CallsPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const msg =
            p.error ||
            (p.originalAction === 'dial'
              ? 'Call dial failed on device'
              : p.originalAction === 'delete'
                ? 'Delete failed on device'
                : p.originalAction === 'clear'
                  ? 'Clear failed on device'
                  : 'Calls command failed');
          toast.error(msg);
        }
        if (p.action === 'delete') {
          if (p.success) toast.success('Call log entry deleted');
          else toast.error('Failed to delete call log entry');
        }
        if (p.action === 'dial') {
          if (p.success) toast.success(`Call initiated to ${p.number}`);
          else toast.error(`Failed to dial ${p.number}`);
        }
        if (p.action === 'clear') {
          if (p.success) toast.success(`Cleared ${p.deletedCount ?? 'all'} entries from device`);
          else toast.error('Failed to clear call log on device');
        }
        if (p.action === 'new' && p.call) {
          const typeLabel =
            p.call.type === 1 ? 'Incoming' : p.call.type === 2 ? 'Outgoing' : p.call.type === 3 ? 'Missed' : 'Call';
          const who = p.call.name || p.call.number || 'Unknown';
          toast.info(`${typeLabel} call: ${who}`);
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  useRefreshShortcut(fetchCalls);

  const filtered = useMemo(() => {
    let list = calls;
    if (filter !== 'all') list = list.filter((c) => (TYPE_CONFIG[c.type]?.filter || 'all') === filter);
    if (timeFilter !== 'all') {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const cutoff =
        timeFilter === 'today'
          ? startOfToday
          : timeFilter === '7d'
            ? now.getTime() - 7 * 24 * 60 * 60 * 1000
            : now.getTime() - 30 * 24 * 60 * 60 * 1000;
      list = list.filter((c) => new Date(c.date).getTime() >= cutoff);
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter((c) => c.number.includes(q) || (c.name || '').toLowerCase().includes(q));
    }
    const sorted = [...list].sort((a, b) => {
      const da = new Date(a.date).getTime();
      const db = new Date(b.date).getTime();
      return sortDir === 'desc' ? db - da : da - db;
    });
    return sorted;
  }, [calls, filter, timeFilter, deferredSearch, sortDir]);

  const visible = useMemo(() => filtered.slice(0, page * PAGE_SIZE), [filtered, page]);

  const stats = useMemo(() => {
    const totalSeconds = calls.reduce((sum, c) => sum + safeNum(c.duration, 0), 0);
    return {
      total: calls.length,
      incoming: calls.filter((c) => c.type === 1).length,
      outgoing: calls.filter((c) => c.type === 2).length,
      missed: calls.filter((c) => c.type === 3).length,
      rejected: calls.filter((c) => c.type === 5 || c.type === 6).length,
      totalTalkTime: totalSeconds,
    };
  }, [calls]);

  const dailyStats = useMemo(() => {
    const days: {
      date: Date;
      label: string;
      count: number;
      duration: number;
      incoming: number;
      outgoing: number;
      missed: number;
    }[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      d.setHours(0, 0, 0, 0);
      days.push({
        date: d,
        label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }),
        count: 0,
        duration: 0,
        incoming: 0,
        outgoing: 0,
        missed: 0,
      });
    }
    const dayMs = 24 * 60 * 60 * 1000;
    for (const c of calls) {
      const callTime = new Date(c.date).getTime();
      if (!Number.isFinite(callTime)) continue;

      for (let i = 0; i < days.length; i++) {
        const dayEnd = days[i].date.getTime() + dayMs;
        if (callTime >= days[i].date.getTime() && callTime < dayEnd) {
          days[i].count++;
          days[i].duration += safeNum(c.duration, 0);
          if (c.type === 1) days[i].incoming++;
          else if (c.type === 2) days[i].outgoing++;
          else if (c.type === 3) days[i].missed++;
          break;
        }
      }
    }
    return days;
  }, [calls]);

  const maxDailyCount = Math.max(1, ...dailyStats.map((d) => d.count));
  const [showStats, setShowStats] = useState(false);

  const filteredTotal = useMemo(() => filtered.length, [filtered]);

  const deleteCall = useCallback(async () => {
    if (!selected || selected.id == null) return;
    try {
      await send('calls', 'delete', { id: selected.id });
    } catch {}
    setModal('none');
    setSelected(null);
  }, [send, selected]);

  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of visible) {
        if (c.id != null) next.add(c.id);
      }
      return next;
    });
  }, [visible]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const bulkDelete = useCallback(async () => {
    const ids = Array.from(selectedIds);
    let okCount = 0;
    let failCount = 0;
    for (const id of ids) {
      try {
        await send('calls', 'delete', { id });
        okCount++;
      } catch {
        failCount++;
      }
    }
    if (okCount > 0) toast.success(`Deleted ${okCount} entr${okCount === 1 ? 'y' : 'ies'}`);
    if (failCount > 0) toast.error(`Failed to delete ${failCount} entr${failCount === 1 ? 'y' : 'ies'}`);
    setModal('none');
    setSelectedIds(new Set());
    setBulkMode(false);
  }, [send, selectedIds]);

  const clearAllOnDevice = useCallback(async () => {
    try {
      await send('calls', 'clear');
    } catch {}
    setModal('none');
  }, [send]);

  const handleDial = useCallback(
    async (number: string) => {
      if (!isValidDialNumber(number)) {
        toast.error('Invalid phone number in call log entry.');
        return;
      }
      try {
        await send('calls', 'dial', { number });
      } catch {}
    },
    [send],
  );

  const handleDialSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const num = dialNumber.trim();
      if (!num) return;

      if (!isValidDialNumber(num)) {
        toast.error('Invalid phone number. Use digits, +, *, # and separators only.');
        return;
      }
      try {
        await send('calls', 'dial', { number: num });
        setDialNumber('');
        setModal('none');
      } catch {}
    },
    [send, dialNumber],
  );

  function isValidDialNumber(phone: string): boolean {
    if (!phone) return false;
    let digitCount = 0;
    for (const ch of phone) {
      if (/\d/.test(ch)) {
        digitCount++;
      } else if (
        ch !== '+' &&
        ch !== '*' &&
        ch !== '#' &&
        ch !== ' ' &&
        ch !== '-' &&
        ch !== '(' &&
        ch !== ')' &&
        ch !== '.'
      ) {
        return false;
      }
    }
    return digitCount >= 3;
  }

  const copyNumber = useCallback((num: string) => {
    navigator.clipboard.writeText(num).catch(() => {});
    toast.success('Number copied');
  }, []);

  const sendSMS = useCallback(
    (number: string) => {
      navigate(`/device/${clientId}/sms?phone=${encodeURIComponent(number)}`);
    },
    [navigate, clientId],
  );

  const dataActions = buildDataActions({ data: calls, exportPrefix: 'calls', onClear: clearData });

  const allActions = useMemo(
    () => [
      ...dataActions.slice(0, -1),
      {
        label: showStats ? 'Hide Stats' : 'Statistics',
        icon: BarChart3,
        onClick: () => setShowStats((s) => !s),
        disabled: calls.length === 0,
      },
      {
        label: 'Export PDF',
        icon: FileText,
        onClick: () => import('@/shared/export-pdf').then(({ exportCallsPdf }) => exportCallsPdf(calls, clientId)),
        disabled: calls.length === 0,
      },
      {
        label: 'Clear All on Device',
        icon: Trash2,
        onClick: () => setModal('clearAll'),
        variant: 'destructive' as const,
        disabled: !online || calls.length === 0,
      },
      dataActions[dataActions.length - 1],
    ],
    [dataActions, online, calls, clientId, showStats],
  );

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  const showFiltered = filter !== 'all' || search.trim() || timeFilter !== 'all';
  if (showFiltered) {
    subtitleParts.push(`${filteredTotal} shown · ${stats.total} total`);
  } else {
    subtitleParts.push(`${stats.total} calls · ${stats.incoming} in · ${stats.outgoing} out · ${stats.missed} missed`);
  }
  if (stats.totalTalkTime > 0) subtitleParts.push(`Talk: ${formatTotalDuration(stats.totalTalkTime)}`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  const filterCounts: Record<FilterKey, number> = {
    all: stats.total,
    incoming: stats.incoming,
    outgoing: stats.outgoing,
    missed: stats.missed,
    rejected: stats.rejected,
  };

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Call Logs"
        subtitle={subtitle}
        actions={[
          {
            label: bulkMode ? 'Exit Select' : 'Select',
            icon: CheckSquare,
            onClick: () => {
              setBulkMode((b) => !b);
              if (bulkMode) clearSelection();
            },
            disabled: calls.length === 0,
            variant: 'outline',
          },
          { label: 'Dial', icon: PhoneCall, onClick: () => setModal('dial'), disabled: !online, variant: 'outline' },
          {
            label: 'Fetch',
            icon: Phone,
            onClick: fetchCalls,
            disabled: loading || commandStatus === 'sending' || !online,
          },
        ]}
        moreActions={<DataActionsMenu actions={allActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {error && <ErrorAlert message={error} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={6} />
      ) : calls.length === 0 ? (
        <EmptyState
          icon={Phone}
          title="No call logs"
          description="Click Fetch to retrieve call history"
          action={{
            label: 'Fetch Calls',
            onClick: fetchCalls,
            disabled: loading || commandStatus === 'sending' || !online,
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchInput
              placeholder="Search by number or name..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
                clearSelection();
              }}
              onClear={() => {
                setSearch('');
                setPage(1);
                clearSelection();
              }}
              containerClassName="flex-1 min-w-[200px]"
              className="h-8 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              className="h-8 shrink-0 text-xs gap-1.5"
              data-tooltip={sortDir === 'desc' ? 'Newest first' : 'Oldest first'}
            >
              {sortDir === 'desc' ? (
                <PhoneIncoming className="h-3.5 w-3.5" />
              ) : (
                <PhoneOutgoing className="h-3.5 w-3.5" />
              )}
              {sortDir === 'desc' ? 'Newest' : 'Oldest'}
            </Button>
          </div>

          {showStats && (
            <Card className="p-4 space-y-3 animate-in-fast">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  <span className="text-sm font-medium">Call Activity (Last 14 Days)</span>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowStats(false)}>
                  Hide
                </Button>
              </div>
              {}
              <div className="flex items-end gap-1 h-32 pt-2">
                {dailyStats.map((d, i) => (
                  <div
                    key={i}
                    className="group flex-1 flex flex-col items-center gap-1"
                    data-tooltip={`${d.label}: ${d.count} calls, ${formatTotalDuration(d.duration)}`}
                  >
                    <div className="text-[9px] tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                      {d.count > 0 ? d.count : ''}
                    </div>
                    <div className="flex w-full flex-col-reverse gap-0.5" style={{ height: '80px' }}>
                      {d.incoming > 0 && (
                        <div
                          className="w-full rounded-t-sm bg-success/70 transition-all duration-200 group-hover:bg-success"
                          style={{
                            height: `${(d.incoming / maxDailyCount) * 100}%`,
                            minHeight: d.incoming > 0 ? '3px' : 0,
                          }}
                        />
                      )}
                      {d.outgoing > 0 && (
                        <div
                          className="w-full rounded-t-sm bg-primary/70 transition-all duration-200 group-hover:bg-primary"
                          style={{
                            height: `${(d.outgoing / maxDailyCount) * 100}%`,
                            minHeight: d.outgoing > 0 ? '3px' : 0,
                          }}
                        />
                      )}
                      {d.missed > 0 && (
                        <div
                          className="w-full rounded-t-sm bg-destructive/70 transition-all duration-200 group-hover:bg-destructive"
                          style={{
                            height: `${(d.missed / maxDailyCount) * 100}%`,
                            minHeight: d.missed > 0 ? '3px' : 0,
                          }}
                        />
                      )}
                    </div>
                    <div className="whitespace-nowrap text-[8px] tabular-nums text-muted-foreground">
                      {d.label.split(' ')[1] ?? d.label}
                    </div>
                  </div>
                ))}
              </div>
              {}
              <div className="flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground">
                <div className="flex items-center gap-1">
                  <div className="h-2 w-2 rounded-sm bg-success/70" /> Incoming ({stats.incoming})
                </div>
                <div className="flex items-center gap-1">
                  <div className="h-2 w-2 rounded-sm bg-primary/70" /> Outgoing ({stats.outgoing})
                </div>
                <div className="flex items-center gap-1">
                  <div className="h-2 w-2 rounded-sm bg-destructive/70" /> Missed ({stats.missed})
                </div>
                <div className="ml-auto">
                  Total talk time:{' '}
                  <span className="font-medium text-foreground tabular-nums">
                    {formatTotalDuration(stats.totalTalkTime)}
                  </span>
                </div>
              </div>
            </Card>
          )}

          {bulkMode && (
            <div className="flex items-center gap-2 p-2 rounded-md border border-primary/30 bg-primary/5">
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
                onClick={() => setModal('bulkDelete')}
                disabled={selectedIds.size === 0 || !online}
              >
                <Trash2 className="h-3 w-3" /> Delete Selected
              </Button>
            </div>
          )}

          <Tabs className="overflow-x-auto">
            <div className="flex items-center gap-2">
              <TabsList variant="pill">
                {FILTER_OPTIONS.map((opt) => (
                  <TabsTrigger
                    key={opt.value}
                    variant="pill"
                    active={filter === opt.value}
                    onClick={() => {
                      setFilter(opt.value);
                      setPage(1);
                      clearSelection();
                    }}
                  >
                    {opt.label}
                    {filterCounts[opt.value] > 0 ? ` (${filterCounts[opt.value]})` : ''}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>

          <Tabs className="overflow-x-auto">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground mr-1">Time</span>
              <TabsList variant="pill">
                {TIME_FILTER_OPTIONS.map((opt) => (
                  <TabsTrigger
                    key={opt.value}
                    variant="pill"
                    active={timeFilter === opt.value}
                    onClick={() => {
                      setTimeFilter(opt.value);
                      setPage(1);
                      clearSelection();
                    }}
                  >
                    {opt.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>

          {visible.length === 0 ? (
            <Card className="py-12">
              <div className="flex flex-col items-center justify-center text-center text-muted-foreground">
                <div className="relative mb-3 inline-block">
                  <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl" />
                  <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-hairline bg-card">
                    <Phone className="h-5 w-5 text-muted-foreground/60" />
                  </div>
                </div>
                <p className="text-sm">No calls match this filter</p>
              </div>
            </Card>
          ) : (
            <div className="space-y-1.5">
              {visible.map((call, i) => (
                <CallRow
                  key={`call-${call.id ?? `${call.number}-${call.date}-${call.type}-${i}`}`}
                  call={call}
                  online={online}
                  bulkMode={bulkMode}
                  selected={call.id != null && selectedIds.has(call.id)}
                  onToggleSelect={toggleSelect}
                  onDial={handleDial}
                  onSendSMS={sendSMS}
                  onCopyNumber={copyNumber}
                  onDelete={(c) => {
                    setSelected(c);
                    setModal('delete');
                  }}
                />
              ))}
            </div>
          )}

          <LoadMoreButton visible={visible.length} total={filtered.length} onLoadMore={() => setPage((p) => p + 1)} />
        </>
      )}

      <Dialog open={modal === 'delete'} onOpenChange={(o) => !o && setModal('none')} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base">Delete call log entry?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Delete {selected?.name || selected?.number || 'this entry'} from the device's call log? This cannot be
              undone.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteCall}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'dial'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setDialNumber('');
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-primary" /> Quick Dial
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDialSubmit}>
            <DialogBody>
              <Input
                placeholder="Phone number..."
                value={dialNumber}
                onChange={(e) => setDialNumber(e.target.value)}
                className="h-9 text-sm font-mono"
                disabled={!online}
                autoFocus
              />
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => {
                  setModal('none');
                  setDialNumber('');
                }}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!dialNumber.trim() || !online}>
                <Phone className="h-3.5 w-3.5" /> Dial
              </Button>
            </DialogFooter>
          </form>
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
            <DialogTitle className="text-base flex items-center gap-2">
              <XCircle className="h-4 w-4 text-destructive" /> Clear All on Device?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will permanently delete{' '}
              <span className="font-medium text-foreground">{stats.total} call log entries</span> from the device's call
              history. This cannot be undone.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={clearAllOnDevice}>
              <Trash2 className="h-3.5 w-3.5" /> Clear All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'bulkDelete'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" /> Delete {selectedIds.size} entries?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will permanently delete{' '}
              <span className="font-medium text-foreground">
                {selectedIds.size} call log entr{selectedIds.size === 1 ? 'y' : 'ies'}
              </span>{' '}
              from the device. This cannot be undone.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={bulkDelete}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface CallRowProps {
  call: CallRecord;
  online: boolean;
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: number) => void;
  onDial: (number: string) => void;
  onSendSMS: (number: string) => void;
  onCopyNumber: (number: string) => void;
  onDelete: (call: CallRecord) => void;
}

export const CallRow = memo(function CallRow({
  call,
  online,
  bulkMode = false,
  selected = false,
  onToggleSelect,
  onDial,
  onSendSMS,
  onCopyNumber,
  onDelete,
}: CallRowProps) {
  const config = TYPE_CONFIG[call.type] || {
    icon: Phone,
    label: `Type ${call.type}`,
    color: 'text-muted-foreground',
    filter: 'all' as FilterKey,
    badge: 'outline' as const,
  };
  const Icon = config.icon;
  const displayName = call.name || call.number || 'Unknown';
  const hasName = !!call.name;
  const flag = call.countryIso ? getCountryFlag(call.countryIso) : '';
  const handleRowClick = bulkMode && call.id != null && onToggleSelect ? () => onToggleSelect(call.id!) : undefined;
  return (
    <Card
      variant="default"
      className={cn(
        'p-2.5 hover:border-primary/30 transition-all duration-200 group',
        selected && 'border-primary/50 bg-primary/5',
        handleRowClick && 'cursor-pointer',
      )}
      onClick={handleRowClick}
    >
      <div className="flex items-center gap-3">
        {bulkMode && (
          <Checkbox
            checked={selected}
            onCheckedChange={() => call.id != null && onToggleSelect?.(call.id)}
            disabled={call.id == null}
            className="shrink-0"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        )}
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-medium text-sm overflow-hidden">
          {hasName ? getInitials(call.name) : <Phone className="h-4 w-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Icon className={cn('h-3.5 w-3.5 shrink-0', config.color)} />
            <span className="text-sm font-medium truncate">{displayName}</span>
            {flag && (
              <span className="text-xs shrink-0" title={call.countryIso}>
                {flag}
              </span>
            )}
            {call.phoneAccountId && (
              <Badge
                variant="secondary"
                className="text-[9px] shrink-0"
                data-tooltip={`Phone account: ${call.phoneAccountId}`}
              >
                SIM
              </Badge>
            )}
            <Badge variant={config.badge} className="text-[9px] shrink-0">
              {config.label}
            </Badge>
          </div>
          <div className="flex items-center gap-3 mt-0.5">
            {hasName && <span className="font-mono text-xs text-muted-foreground">{call.number || '-'}</span>}
            <span className="text-[11px] text-muted-foreground/70 tabular-nums">{formatDuration(call.duration)}</span>
            <span className="text-[11px] text-muted-foreground/70 hidden sm:inline tabular-nums">
              {call.date ? formatDate(call.date) : ''}
            </span>
          </div>
        </div>
        {!bulkMode && (
          <DropdownMenu
            align="end"
            trigger={
              <Button variant="ghost" size="icon-sm" disabled={!online} data-tooltip="Actions">
                <MoreVertical className="h-4 w-4" />
              </Button>
            }
          >
            <DropdownMenuItem icon={Phone} onClick={() => onDial(call.number)}>
              Dial
            </DropdownMenuItem>
            <DropdownMenuItem icon={MessageSquare} onClick={() => onSendSMS(call.number)}>
              Send SMS
            </DropdownMenuItem>
            <DropdownMenuItem icon={Copy} onClick={() => onCopyNumber(call.number)}>
              Copy Number
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive icon={Trash2} onClick={() => onDelete(call)}>
              Delete
            </DropdownMenuItem>
          </DropdownMenu>
        )}
      </div>
    </Card>
  );
});
