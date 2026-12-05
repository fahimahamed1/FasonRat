import { useEffect, useRef, useState, useCallback, useMemo, useDeferredValue } from 'react';
import { logsApi } from '@/models/logs/api';
import type { LogEntry } from '@/shared/types';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/search-input';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/empty-state';
import { Terminal, RefreshCw, Trash2, AlertCircle, ChevronUp, ChevronDown } from 'lucide-react';
import { formatDate, cn } from '@/shared/utils';
import { useConfirm } from '@/components/ConfirmDialog';
import { useAuthStore } from '@/store/auth';
import { LoadMoreButton } from '@/components/ui/load-more-button';

const logTypes = [
  'ALL',
  'INFO',
  'SUCCESS',
  'ERROR',
  'WARNING',
  'CONNECTION',
  'DISCONNECTION',
  'COMMAND',
  'DATA',
  'AUTH',
];
const logCategories = ['ALL', 'SYSTEM', 'CLIENT', 'SOCKET', 'QUEUE', 'HTTP', 'BUILD', 'SECURITY'];

export default function LogsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const [visibleCount, setVisibleCount] = useState(50);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { hasPermission } = useAuthStore();
  const canClearLogs = hasPermission('logs:clear');

  const [fetchError, setFetchError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadLogs = useCallback(
    async (opts?: { type?: string; category?: string; search?: string }) => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setFetchError(null);
      try {
        const res = await logsApi.getLogs(
          {
            type: (opts?.type || typeFilter) !== 'ALL' ? opts?.type || typeFilter : undefined,
            category: (opts?.category || categoryFilter) !== 'ALL' ? opts?.category || categoryFilter : undefined,
            search: opts?.search || search || undefined,
            limit: 500,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (res.data.success) setLogs(res.data.data || []);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const msg =
          (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to load logs';
        setFetchError(msg);
      }
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    },
    [typeFilter, categoryFilter, search],
  );

  useEffect(() => {
    loadLogs({ type: typeFilter, category: categoryFilter, search: search || undefined });
  }, [typeFilter, categoryFilter, search, loadLogs]);

  const clearLogs = async () => {
    const ok = await confirm({
      title: 'Clear All Logs',
      description: 'Clear all logs? This is irreversible.',
      confirmLabel: 'Clear All',
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      await logsApi.clear();
      setLogs([]);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to clear logs';
      setFetchError(msg);
    }
  };

  const deferredSearchInput = useDeferredValue(searchInput);
  useEffect(() => {
    if (deferredSearchInput === search) return;
    setSearch(deferredSearchInput);
  }, [deferredSearchInput, search]);

  const sortedLogs = useMemo(() => {
    if (sortDir === 'desc') return logs;
    return [...logs].reverse();
  }, [logs, sortDir]);

  const sortedVisible = useMemo(() => sortedLogs.slice(0, visibleCount), [sortedLogs, visibleCount]);

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'ERROR':
        return 'text-destructive';
      case 'WARNING':
        return 'text-warning';
      case 'SUCCESS':
      case 'CONNECTION':
        return 'text-success';
      case 'DISCONNECTION':
        return 'text-muted-foreground';
      case 'INFO':
        return 'text-primary';
      default:
        return 'text-foreground';
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'ERROR':
        return <Badge variant="destructive">{type}</Badge>;
      case 'WARNING':
        return <Badge variant="warning">{type}</Badge>;
      case 'SUCCESS':
        return <Badge variant="success">{type}</Badge>;
      case 'CONNECTION':
        return (
          <Badge variant="success" dot>
            {type}
          </Badge>
        );
      case 'DISCONNECTION':
        return <Badge variant="offline">{type}</Badge>;
      case 'INFO':
        return <Badge variant="live">{type}</Badge>;
      case 'AUTH':
        return <Badge variant="warning">{type}</Badge>;
      case 'COMMAND':
        return <Badge variant="default">{type}</Badge>;
      case 'DATA':
        return <Badge variant="secondary">{type}</Badge>;
      default:
        return <Badge variant="outline">{type}</Badge>;
    }
  };

  return (
    <div className="space-y-5 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <Terminal className="relative h-4.5 w-4.5 text-primary" />
            </div>
            Activity Logs
          </h1>
          <p className="text-sm text-muted-foreground">Monitor server activity and events in real time.</p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <Button onClick={() => loadLogs()} variant="outline" disabled={loading} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {canClearLogs && (
            <Button onClick={clearLogs} variant="destructive" size="sm">
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>
      </div>

      {fetchError && (
        <div
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="flex-1">{fetchError}</span>
          <Button variant="ghost" size="xs" onClick={() => loadLogs()} className="hover:text-destructive">
            Retry
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="space-y-3 p-4">
          <SearchInput
            placeholder="Search log messages..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onClear={() => {
              setSearchInput('');
              setSearch('');
              setVisibleCount(50);
            }}
            className="font-mono text-sm"
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Type</p>
              <Select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setVisibleCount(50);
                }}
                options={logTypes.map((t) => ({ value: t, label: t }))}
                className="sm:w-48"
              />
            </div>
            <div className="flex-1 space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Category</p>
              <Select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setVisibleCount(50);
                }}
                options={logCategories.map((c) => ({ value: c, label: c }))}
                className="sm:w-48"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {logs.length === 0 ? (
        <Card>
          <EmptyState
            icon={Terminal}
            title="No logs found"
            description={
              search || typeFilter !== 'ALL' || categoryFilter !== 'ALL'
                ? 'Try adjusting your filters or search term.'
                : 'Server events will appear here as they occur.'
            }
            action={{ label: 'Refresh', onClick: () => loadLogs(), loading }}
            size="lg"
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-hairline bg-muted/30 px-4 py-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span className="tabular-nums">{logs.length}</span> entries
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {}
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                className="text-xs gap-1.5"
                data-tooltip={sortDir === 'desc' ? 'Newest first' : 'Oldest first'}
              >
                {sortDir === 'desc' ? (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                )}
                {sortDir === 'desc' ? 'Newest' : 'Oldest'}
              </Button>
              <span className="h-2 w-2 rounded-full bg-success animate-pulse-live" aria-hidden="true" />
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">live feed</span>
            </div>
          </div>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[140px]">Type</TableHead>
                  <TableHead className="w-[120px]">Category</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead className="w-[180px] text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedVisible.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>{getTypeBadge(log.type)}</TableCell>
                    <TableCell className="text-xs uppercase tracking-wider text-muted-foreground">
                      {log.category}
                    </TableCell>
                    <TableCell className="max-w-[480px]">
                      <p className={cn('truncate font-mono text-xs', getTypeColor(log.type))} title={log.message}>
                        {log.message}
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground tabular-nums">
                      {formatDate(log.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="divide-y divide-hairline bg-inset/30 md:hidden">
            {sortedVisible.map((log) => (
              <div key={log.id} className="space-y-1.5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {getTypeBadge(log.type)}
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {log.category}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                    {formatDate(log.created_at)}
                  </span>
                </div>
                <p className={cn('font-mono text-xs leading-relaxed break-words', getTypeColor(log.type))}>
                  {log.message}
                </p>
              </div>
            ))}
          </div>
          {visibleCount < sortedLogs.length && (
            <div className="border-t border-hairline p-3">
              <LoadMoreButton
                visible={visibleCount}
                total={sortedLogs.length}
                onLoadMore={() => setVisibleCount((c) => c + 50)}
              />
            </div>
          )}
        </Card>
      )}
      {confirmDialog}
    </div>
  );
}
