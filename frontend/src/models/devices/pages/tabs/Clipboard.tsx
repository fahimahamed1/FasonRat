import { useState, useCallback, useEffect, useMemo, useDeferredValue, useRef, memo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, ClipboardEntry } from '@/shared/types';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import {
  DevicePageHeader,
  EmptyState,
  ErrorAlert,
  LoadingSkeleton,
  SectionCard,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast-store';
import { SearchInput } from '@/components/ui/search-input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Clipboard as ClipboardIcon,
  Eye,
  EyeOff,
  Copy,
  Check,
  Trash2,
  Send,
  Search,
  ExternalLink,
  Phone,
  KeyRound,
} from 'lucide-react';
import {
  cn,
  formatDate,
  timeAgo,
  classifyClipboard,
  maskSensitive,
  extractUrl,
  maskCreditCard,
  type ClipboardContentType,
} from '@/shared/utils';

const TYPE_BADGE: Record<
  ClipboardContentType,
  {
    variant: 'default' | 'secondary' | 'outline' | 'success' | 'destructive' | 'warning';
    icon: typeof KeyRound | null;
    label: string;
  }
> = {
  url: { variant: 'secondary', icon: ExternalLink, label: 'URL' },
  email: { variant: 'secondary', icon: null, label: 'Email' },
  phone: { variant: 'secondary', icon: Phone, label: 'Phone' },
  ip: { variant: 'outline', icon: null, label: 'IP' },
  json: { variant: 'outline', icon: null, label: 'JSON' },
  password: { variant: 'destructive', icon: KeyRound, label: 'Password' },
  credit_card: { variant: 'destructive', icon: null, label: 'Card' },
  crypto_address: { variant: 'warning', icon: null, label: 'Crypto' },
  code: { variant: 'outline', icon: null, label: 'Code' },
  text: { variant: 'secondary', icon: null, label: 'Text' },
};

interface ClipPayload {
  action: string;
  text?: string;
  length?: number;
  label?: string | null;
  mimeType?: string | null;
  timestamp?: string;
  running?: boolean;
  set?: boolean;
  success?: boolean;
  cleared?: boolean;
  deleted?: boolean;
  error?: string;
  originalAction?: string;
}

const TRUNCATE_LENGTH = 200;

const AUTO_FETCH_COOLDOWN_MS = 30_000;

function SourceBadge({ label, typeIcon: TypeIcon }: { label?: string | null; typeIcon?: typeof KeyRound | null }) {
  const initial = label ? label.trim().charAt(0).toUpperCase() : 'C';
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
      {TypeIcon ? <TypeIcon className="h-4 w-4" /> : <span className="text-xs font-semibold">{initial}</span>}
    </div>
  );
}

export default function ClipboardPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [monitoring, setMonitoring] = useState(false);
  const [search, setSearch] = useState('');

  const [typeFilter, setTypeFilter] = useState<ClipboardContentType | 'all'>('all');
  const [modal, setModal] = useState<'none' | 'set' | 'clearDevice'>('none');
  const [setText, setSetText] = useState('');
  const [expandedSet, setExpandedSet] = useState<Set<number>>(new Set());
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const {
    data: clipboard,
    loading,
    error,
    refresh,
    lastUpdated,
    send,
    commandStatus,
    commandSummary,
    clearData,
  } = useDeviceData<ClipboardEntry[], ClipPayload>({
    clientId,
    page: 'clipboard',
    eventName: 'client:clipboard',
    extractSnapshot: (d) => {
      const list = Array.isArray(d.list) ? d.list : [];
      return [...list].reverse();
    },
    initialValue: [],
    skipRefreshOnActions: new Set(['status', 'read', 'start', 'stop', 'set', 'changed', 'delete', 'clear']),
    reducer: (s, p) => {
      if (p.action === 'changed' && p.text) {
        return [
          {
            text: p.text,
            length: p.length ?? p.text.length,
            label: p.label ?? null,
            mimeType: p.mimeType ?? null,
            timestamp: p.timestamp ?? new Date().toISOString(),
          },
          ...s,
        ].slice(0, 200);
      }
      if (p.action === 'set' && p.success && p.text) {
        return [
          {
            text: p.text,
            length: p.length ?? p.text.length,
            label: 'fason',
            mimeType: null,
            timestamp: new Date().toISOString(),
          },
          ...s,
        ].slice(0, 200);
      }
      if (p.action === 'delete' && p.success && p.timestamp) {
        return s.filter((c) => c.timestamp !== p.timestamp);
      }
      return s;
    },
  });

  const fetchClipboard = useCallback(async () => {
    try {
      await send('clipboard', 'read');
    } catch {}
  }, [send]);

  const startMonitor = useCallback(async () => {
    try {
      await send('clipboard', 'start');
    } catch {}
  }, [send]);

  const stopMonitor = useCallback(async () => {
    try {
      await send('clipboard', 'stop');
    } catch {}
  }, [send]);

  const setClipboard = useCallback(async () => {
    const text = setText.trim();
    if (!text) return;
    try {
      await send('clipboard', 'set', { text });
      setModal('none');
      setSetText('');
    } catch {}
  }, [send, setText]);

  const lastAutoFetchRef = useRef(0);
  useEffect(() => {
    lastAutoFetchRef.current = 0;
  }, [clientId]);
  useEffect(() => {
    if (!online) return;
    send('clipboard', 'status').catch(() => {});
    const now = Date.now();
    if (now - lastAutoFetchRef.current > AUTO_FETCH_COOLDOWN_MS) {
      lastAutoFetchRef.current = now;
      fetchClipboard();
    }
  }, [online, send, fetchClipboard]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        send('clipboard', 'status').catch(() => {});
        fetchClipboard();
      },
      clientId,
    );
    return unsub;
  }, [clientId, send, fetchClipboard]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:clipboard',
      (cid: string, p: ClipPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          toast.error('Clipboard error', p.error || 'Clipboard command failed');
        }
        if (p.action === 'start' && p.running === true) setMonitoring(true);
        if (p.action === 'stop' && p.running === false) setMonitoring(false);
        if (p.action === 'status') setMonitoring(p.running === true);
        if (p.action === 'set') {
          if (p.success) toast.success('Clipboard set on device');
          else toast.error('Failed to set clipboard');
        }
        if (p.action === 'delete') {
          if (p.success) toast.success('Entry deleted');
          else toast.error('Failed to delete entry');
        }
        if (p.action === 'clear') {
          if (p.success) toast.success('Device clipboard cleared');
          else toast.error('Failed to clear device clipboard');
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId, refresh]);

  useRefreshShortcut(fetchClipboard);

  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    let result = clipboard;
    if (typeFilter !== 'all') {
      result = result.filter((c) => classifyClipboard(c.text).type === typeFilter);
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter(
        (c) =>
          c.text.toLowerCase().includes(q) ||
          (c.label ?? '').toLowerCase().includes(q) ||
          (c.mimeType ?? '').toLowerCase().includes(q),
      );
    }
    return result;
  }, [clipboard, deferredSearch, typeFilter]);

  const typeCounts = useMemo(() => {
    const counts = new Map<ClipboardContentType, number>();
    for (const c of clipboard) {
      const t = classifyClipboard(c.text).type;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return counts;
  }, [clipboard]);

  const copyEntry = useCallback(async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedIdx(null), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  }, []);

  const pushToDevice = useCallback(
    async (text: string) => {
      try {
        await send('clipboard', 'set', { text });
        toast.success('Pushed to device clipboard');
      } catch {}
    },
    [send],
  );

  const deleteEntry = useCallback(
    async (timestamp: string, text?: string) => {
      try {
        await send('clipboard', 'delete', { timestamp, ...(text !== undefined ? { text } : {}) });
      } catch {}
    },
    [send],
  );

  const clearDeviceClipboard = useCallback(async () => {
    try {
      await send('clipboard', 'clear');
    } catch {}
    setModal('none');
  }, [send]);

  const toggleExpand = useCallback((idx: number) => {
    setExpandedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const dataActions = buildDataActions({ data: clipboard, exportPrefix: 'clipboard', onClear: clearData });

  const allActions = useMemo(
    () => [
      ...dataActions.slice(0, -1),
      {
        label: 'Clear Device Clipboard',
        icon: Trash2,
        onClick: () => setModal('clearDevice'),
        variant: 'destructive' as const,
        disabled: !online,
      },
      dataActions[dataActions.length - 1],
    ],
    [dataActions, online],
  );

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  if (monitoring) subtitleParts.push('Monitoring');
  subtitleParts.push(`${clipboard.length} entries`);
  if (typeFilter !== 'all') subtitleParts.push(`${filtered.length} ${TYPE_BADGE[typeFilter].label.toLowerCase()}`);
  else if (search.trim()) subtitleParts.push(`${filtered.length} matching`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Clipboard"
        subtitle={subtitle}
        badge={monitoring ? { label: 'Monitoring', variant: 'live', dot: true } : undefined}
        actions={[
          { label: 'Set', icon: Send, onClick: () => setModal('set'), disabled: !online, variant: 'outline' },
          {
            label: 'Fetch',
            icon: ClipboardIcon,
            onClick: fetchClipboard,
            disabled: loading || commandStatus === 'sending',
          },
          monitoring
            ? {
                label: 'Stop',
                icon: EyeOff,
                onClick: stopMonitor,
                disabled: commandStatus === 'sending',
                variant: 'destructive',
              }
            : {
                label: 'Monitor',
                icon: Eye,
                onClick: startMonitor,
                disabled: commandStatus === 'sending',
                variant: 'outline',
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
        <LoadingSkeleton rows={4} />
      ) : clipboard.length === 0 ? (
        <EmptyState
          icon={ClipboardIcon}
          title={monitoring ? 'Monitoring, waiting for changes' : 'No clipboard data'}
          description={
            monitoring
              ? 'Copy something on the device and it will appear here.'
              : 'Fetch reads the clipboard, Monitor watches it, Set writes to it.'
          }
          action={
            monitoring
              ? undefined
              : {
                  label: 'Fetch Clipboard',
                  onClick: fetchClipboard,
                  disabled: loading || !online,
                  loading: commandStatus === 'sending',
                }
          }
        />
      ) : (
        <>
          {clipboard.length > 0 && (
            <div className="flex flex-col gap-2">
              <SearchInput
                placeholder="Search clipboard history..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                containerClassName="flex-1"
                className="h-8 text-xs"
              />
              {}
              <Tabs>
                <TabsList variant="pill" className="flex-wrap h-auto">
                  <TabsTrigger variant="pill" active={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
                    All ({clipboard.length})
                  </TabsTrigger>
                  {Array.from(typeCounts.entries()).map(([type, count]) => {
                    const meta = TYPE_BADGE[type];
                    const Icon = meta.icon;
                    return (
                      <TabsTrigger
                        key={type}
                        variant="pill"
                        active={typeFilter === type}
                        onClick={() => setTypeFilter(type)}
                      >
                        {Icon && <Icon className="h-3 w-3" />}
                        {meta.label} ({count})
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              </Tabs>
            </div>
          )}
          {filtered.length === 0 ? (
            <EmptyState icon={Search} title={`No entries match "${search}"`} />
          ) : (
            <SectionCard title={`History (${filtered.length})`} icon={ClipboardIcon}>
              <div className="relative space-y-2">
                <div className="absolute left-[15px] top-2 bottom-2 w-px bg-hairline hidden sm:block" aria-hidden />
                {filtered.map((item, i) => (
                  <ClipboardEntryRow
                    key={`clip-${item.timestamp}-${i}`}
                    item={item}
                    index={i}
                    isExpanded={expandedSet.has(i)}
                    monitoring={monitoring}
                    copiedIdx={copiedIdx}
                    online={online}
                    onToggleExpand={toggleExpand}
                    onCopyEntry={copyEntry}
                    onPushToDevice={pushToDevice}
                    onDeleteEntry={deleteEntry}
                  />
                ))}
              </div>
            </SectionCard>
          )}
        </>
      )}

      <Dialog
        open={modal === 'set'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setSetText('');
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-4 w-4" /> Set Clipboard
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Writes text to the device clipboard, ready to paste.
              </p>
              <div className="space-y-1.5">
                <Label hint={`${setText.length} chars`}>Text</Label>
                <Textarea
                  placeholder="Text to set"
                  value={setText}
                  onChange={(e) => setSetText(e.target.value)}
                  className="min-h-[120px] font-mono"
                  disabled={!online}
                  autoFocus
                />
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setSetText('');
              }}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={setClipboard} disabled={!setText.trim() || !online}>
              <Send className="h-3.5 w-3.5" /> Set
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'clearDevice'}
        onOpenChange={(o) => {
          if (!o) setModal('none');
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" /> Clear Device Clipboard?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Clears the device clipboard, the user loses what was copied.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={clearDeviceClipboard}>
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ClipboardEntryRowProps {
  item: ClipboardEntry;
  index: number;
  isExpanded: boolean;
  monitoring: boolean;
  copiedIdx: number | null;
  online: boolean;
  onToggleExpand: (idx: number) => void;
  onCopyEntry: (text: string, idx: number) => void;
  onPushToDevice: (text: string) => void;
  onDeleteEntry: (timestamp: string, text?: string) => void;
}

export const ClipboardEntryRow = memo(function ClipboardEntryRow({
  item,
  index,
  isExpanded,
  monitoring,
  copiedIdx,
  online,
  onToggleExpand,
  onCopyEntry,
  onPushToDevice,
  onDeleteEntry,
}: ClipboardEntryRowProps) {
  const classification = useMemo(() => classifyClipboard(item.text), [item.text]);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [item.timestamp, item.text]);

  const isSensitive = classification.sensitive;
  const url = classification.type === 'url' ? extractUrl(item.text) : null;

  let displayText: string;
  if (isSensitive && !revealed) {
    if (classification.type === 'credit_card') {
      displayText = maskCreditCard(item.text);
    } else {
      displayText = maskSensitive(item.text);
    }
  } else {
    const shouldTruncate = item.text.length > TRUNCATE_LENGTH;
    displayText = shouldTruncate && !isExpanded ? item.text.slice(0, TRUNCATE_LENGTH) + '...' : item.text;
  }

  const typeBadge = TYPE_BADGE[classification.type];
  const TypeIcon = typeBadge.icon;

  const openUrl = useCallback(() => {
    if (url) {
      try {
        window.open(url, '_blank', 'noopener,noreferrer');
      } catch {
        toast.error('Failed to open URL');
      }
    }
  }, [url]);

  return (
    <div className="group relative flex gap-3 sm:gap-4">
      <div className="hidden sm:flex flex-col items-center pt-2">
        <div
          className={cn(
            'h-3 w-3 rounded-full border-2 border-card z-10',
            monitoring && index === 0 ? 'bg-live animate-pulse-live' : 'bg-primary',
          )}
        />
      </div>
      <div className="flex-1 min-w-0 rounded-md border border-hairline bg-card p-3 hover:border-primary/30 transition-colors">
        <div className="flex items-start gap-2.5">
          <SourceBadge label={item.label} typeIcon={TypeIcon} />
          <div className="flex-1 min-w-0">
            <p
              className={cn(
                'font-mono text-xs break-all bg-inset rounded p-2 whitespace-pre-wrap leading-relaxed',
                isSensitive && !revealed && 'tracking-widest',
              )}
            >
              {displayText || '-'}
            </p>
            <div className="flex items-center gap-2 mt-1.5 text-[10px] text-muted-foreground flex-wrap">
              <span className="tabular-nums">{item.length} chars</span>
              <span aria-hidden>·</span>
              <span className="tabular-nums">{item.timestamp ? formatDate(item.timestamp) : '-'}</span>
              {}
              {classification.type !== 'text' && (
                <Badge variant={typeBadge.variant} className="text-[9px]" dot={isSensitive}>
                  {classification.label}
                </Badge>
              )}
              {item.label && (
                <>
                  <span aria-hidden>·</span>
                  <Badge variant="secondary" className="text-[9px]">
                    {item.label}
                  </Badge>
                </>
              )}
              {item.mimeType && (
                <>
                  <span aria-hidden>·</span>
                  <Badge variant="outline" className="text-[9px]">
                    {item.mimeType}
                  </Badge>
                </>
              )}
              {isSensitive && (
                <button
                  onClick={() => setRevealed((r) => !r)}
                  className="text-primary hover:underline flex items-center gap-1"
                >
                  {revealed ? (
                    <>
                      <EyeOff className="h-3 w-3" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      Reveal
                    </>
                  )}
                </button>
              )}
              {url && (
                <button onClick={openUrl} className="text-primary hover:underline flex items-center gap-1">
                  <ExternalLink className="h-3 w-3" />
                  Open
                </button>
              )}
              {!isSensitive && item.text.length > TRUNCATE_LENGTH && (
                <button
                  onClick={() => onToggleExpand(index)}
                  className={cn('text-primary hover:underline', url || isSensitive ? '' : 'ml-auto')}
                >
                  {isExpanded ? 'Show less' : `Show all (${item.length})`}
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1 shrink-0">
            <Button
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6"
              onClick={() => onCopyEntry(item.text, index)}
              data-tooltip="Copy to panel"
            >
              {copiedIdx === index ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            </Button>
            {}
            <Button
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6"
              onClick={() => onPushToDevice(item.text)}
              disabled={!online}
              data-tooltip="Push to device"
            >
              <Send className="h-3 w-3" />
            </Button>
            {}
            <Button
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6 hover:text-destructive"
              onClick={() => onDeleteEntry(item.timestamp, item.text)}
              data-tooltip="Delete"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
});
