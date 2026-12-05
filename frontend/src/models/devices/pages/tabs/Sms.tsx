import { useState, useCallback, useEffect, useMemo, useRef, memo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { DeviceOutletContext, SmsMessage } from '@/shared/types';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSmsSettings, useScheduledSms } from '@/hooks/useSmsSettings';
import { DevicePageHeader, EmptyState, ErrorAlert, LoadingSkeleton } from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { LoadMoreButton } from '@/components/ui/load-more-button';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast-store';
import {
  Send,
  MessageSquare,
  Trash2,
  ArrowLeft,
  MoreVertical,
  Pencil,
  Copy,
  Mail,
  CheckCheck,
  Settings,
  Clock,
  Shield,
  Bell,
  Forward,
  FileText,
  Plus,
  X,
} from 'lucide-react';
import { cn, timeAgo } from '@/shared/utils';

interface SmsPayload {
  action: string;
  messages?: SmsMessage[];
  phone?: string;
  message?: string;
  date?: string;
  sender?: string;
  body?: string;
  error?: string;
  threadId?: number;
  messageId?: number;
  deleted?: boolean;
  success?: boolean;
  marked?: boolean;

  sent?: boolean;

  originalAction?: string;
  ok?: boolean;

  reason?: string;
  removed?: boolean;
}

interface Conversation {
  address: string;
  threadId?: number;
  person?: string;
  messages: SmsMessage[];
  lastMessage: SmsMessage;
  unread: number;
}

function formatDate(ts: string): string {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 60000) return 'now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (d.toDateString() === now.toDateString())
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatFullDate(ts: string): string {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatTimeOnly(ts: string): string {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(ts: string): string {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function getConversationKey(msg: { threadId?: number; address?: string }): string {
  return msg.threadId ? `t:${msg.threadId}` : msg.address || 'unknown';
}

function displayAddress(conv: { address: string; person?: string }): string {
  return conv.person || conv.address || 'Unknown';
}

const GSM_7_CHARS =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_7_EXTENDED = new Set(['^', '{', '}', '\\', '[', '~', ']', '|', '€']);

function isGsm7(text: string): boolean {
  for (const ch of text) {
    if (!GSM_7_CHARS.includes(ch) && !GSM_7_EXTENDED.has(ch)) return false;
  }
  return true;
}

function smsSegments(text: string): { chars: number; segments: number; encoding: 'GSM-7' | 'UCS-2' } {
  const chars = text.length;
  if (chars === 0) return { chars: 0, segments: 0, encoding: 'GSM-7' };
  const gsm7 = isGsm7(text);

  const singleMax = gsm7 ? 160 : 70;
  const multiMax = gsm7 ? 153 : 67;
  const segments = chars <= singleMax ? 1 : Math.ceil(chars / multiMax);
  return { chars, segments, encoding: gsm7 ? 'GSM-7' : 'UCS-2' };
}

const PAGE_SIZE = 50;

export default function SmsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const markedThreadRef = useRef<Set<string>>(new Set());

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const deferredSearch = useDebouncedValue(search, 250);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [sending, setSending] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [modal, setModal] = useState<
    'none' | 'delete' | 'deleteMsg' | 'compose' | 'settings' | 'schedule' | 'templates'
  >('none');
  const [composePhone, setComposePhone] = useState('');
  const [composeMessage, setComposeMessage] = useState('');
  const [targetMessage, setTargetMessage] = useState<SmsMessage | null>(null);

  const {
    settings,
    addTemplate,
    removeTemplate,
    addKeyword,
    removeKeyword,
    addBlocked,
    removeBlocked,
    updateForwarding,
  } = useSmsSettings(clientId);

  const sendSmsFn = useCallback(async (phone: string, message: string) => {
    await sendSmsRef.current(phone, message);
  }, []);
  const { scheduled, schedule, cancelScheduled } = useScheduledSms(clientId, sendSmsFn);

  const draftKey = selectedKey ? `fason:sms-draft:${clientId}:${selectedKey}` : null;

  const skipNextSaveRef = useRef(false);
  useEffect(() => {
    if (!draftKey) {
      setReplyText('');
      return;
    }
    try {
      const saved = localStorage.getItem(draftKey);

      skipNextSaveRef.current = true;
      setReplyText(saved ?? '');
    } catch {}
  }, [draftKey]);

  const saveDraftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!draftKey) return;

    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    if (saveDraftTimerRef.current) clearTimeout(saveDraftTimerRef.current);
    saveDraftTimerRef.current = setTimeout(() => {
      try {
        if (replyText) localStorage.setItem(draftKey, replyText);
        else localStorage.removeItem(draftKey);
      } catch {}
    }, 500);
    return () => {
      if (saveDraftTimerRef.current) clearTimeout(saveDraftTimerRef.current);
    };
  }, [draftKey, replyText]);

  const {
    data: smsList,
    loading,
    error,
    refresh,
    lastUpdated,
    send,
    commandStatus,
    commandSummary,
    clearData,
  } = useDeviceData<SmsMessage[], SmsPayload>({
    clientId,
    page: 'sms',
    eventName: 'client:sms',
    extractSnapshot: (d) => (Array.isArray(d.list) ? d.list : []),
    initialValue: [],
    skipRefreshOnActions: new Set(['list', 'send', 'sent', 'received', 'delete', 'mark_read', 'error']),
    reducer: (s, p) => {
      if (p.action === 'list' && p.messages) return p.messages;
      if (p.action === 'received' && (p.sender || p.body != null)) {
        const sender = p.sender ?? '';
        const body = p.body ?? '';
        const date = p.date ?? new Date().toISOString();
        const dup = s.slice(0, 10).some((m) => m.address === sender && m.body === body && m.date === date);
        if (dup) return s;
        return [{ address: sender, body, date, type: 1, threadId: p.threadId, read: '0', seen: '0' }, ...s].slice(
          0,
          1000,
        );
      }
      if (p.action === 'sent' && p.phone && p.success !== false) {
        const date = p.date ?? new Date().toISOString();
        const head = s[0];
        if (
          head &&
          head.address === p.phone &&
          head.body === (p.message ?? '') &&
          Math.abs(new Date(head.date).getTime() - new Date(date).getTime()) < 5000
        ) {
          return s;
        }
        return [
          { address: p.phone, body: p.message ?? '', date, type: 2, threadId: p.threadId, read: '1', seen: '1' },
          ...s,
        ].slice(0, 1000);
      }
      if (p.action === 'delete' && p.success) {
        if (p.threadId != null && p.threadId >= 0) return s.filter((m) => m.threadId !== p.threadId);
        if (p.messageId != null && p.messageId >= 0) return s.filter((m) => m.id !== p.messageId);
      }
      if (p.action === 'mark_read' && p.success && p.threadId != null) {
        return s.map((m) => (m.threadId === p.threadId ? { ...m, read: '1', seen: '1' } : m));
      }
      if (p.action === 'error' && p.originalAction === 'send' && p.removed === true) {
        const phone = p.phone ?? '';
        const body = p.message ?? '';
        const idx = s.findIndex((m) => m.type === 2 && m.address === phone && m.body === body);
        if (idx >= 0) {
          const next = s.slice();
          next.splice(idx, 1);
          return next;
        }
      }

      return s;
    },
  });

  const sendSmsRef = useRef(async (_phone: string, _message: string) => {});
  useEffect(() => {
    sendSmsRef.current = async (phone: string, message: string) => {
      await send('sms', 'send', { phone, message });
    };
  }, [send]);

  const fetchSms = useCallback(async () => {
    try {
      await send('sms', 'list', { limit: 500 });
    } catch {}
  }, [send]);

  useAutoFetch({ hasData: smsList.length > 0, commandStatus, fetchFn: fetchSms });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchSms();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchSms]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:sms',
      (cid: string, p: SmsPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const isSendFailure = p.originalAction === 'send';
          const msg =
            p.error ||
            (isSendFailure && p.reason ? `SMS send failed: ${p.reason}` : '') ||
            (isSendFailure ? 'SMS send failed on device' : 'SMS command failed');
          setLocalError(msg);
          toast.error(msg);
        }
        if (p.action === 'delete' && p.success) {
          const what = p.threadId != null && p.threadId >= 0 ? 'Thread' : 'Message';
          toast.success(`${what} deleted`);
          if (p.threadId != null && p.threadId >= 0) setSelectedKey(null);
        } else if (p.action === 'delete' && p.success === false) {
          toast.error('Delete failed', p.error || 'The device rejected the deletion.');
        }
        if (p.action === 'mark_read' && p.success) {
          toast.info('Marked as read');
        }
        if (p.action === 'sent' && p.success === false) {
          toast.error('SMS send rejected by device');
        }

        if (p.action === 'received' && p.sender && p.body) {
          const bodyLower = p.body.toLowerCase();
          const matched = settings.keywordAlerts.filter((k) => bodyLower.includes(k.toLowerCase()));
          if (matched.length > 0) {
            toast.warning(`Keyword "${matched.join(', ')}" in SMS from ${p.sender}`, p.body.slice(0, 100));
          }

          if (settings.forwarding.enabled) {
            const { webhookUrl, forwardToNumber } = settings.forwarding;

            if (webhookUrl && /^https:\/\/[^\s]+$/i.test(webhookUrl)) {
              fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deviceId: clientId, sender: p.sender, body: p.body, date: p.date }),
              }).catch(() => {});
            }
            if (forwardToNumber) {
              send('sms', 'send', { phone: forwardToNumber, message: `[Fwd from ${p.sender}]: ${p.body}` }).catch(
                () => {},
              );
            }
          }
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId, settings.keywordAlerts, settings.forwarding, send]);

  useRefreshShortcut(fetchSms);

  const conversations = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const msg of smsList) {
      const key = getConversationKey(msg);
      let conv = map.get(key);
      if (!conv) {
        conv = {
          address: msg.address,
          threadId: msg.threadId,
          person: msg.person,
          messages: [],
          lastMessage: msg,
          unread: 0,
        };
        map.set(key, conv);
      }
      if (msg.person && !conv.person) conv.person = msg.person;
      conv.messages.push(msg);
      if (!msg.read || msg.read === '0') conv.unread++;
      if (new Date(msg.date).getTime() > new Date(conv.lastMessage.date).getTime()) {
        conv.lastMessage = msg;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.lastMessage.date).getTime() - new Date(a.lastMessage.date).getTime(),
    );
  }, [smsList]);

  const filteredConversations = useMemo(() => {
    let list = conversations;

    if (settings.blocklist.length > 0) {
      const normalize = (n: string) => n.replace(/\D/g, '').slice(-9);
      const blockedSet = new Set(settings.blocklist.map(normalize));
      list = list.filter((c) => {
        const digits = normalize(c.address);
        return digits.length < 9 || !blockedSet.has(digits);
      });
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter(
        (c) =>
          c.address.toLowerCase().includes(q) ||
          (c.person ?? '').toLowerCase().includes(q) ||
          c.lastMessage.body.toLowerCase().includes(q),
      );
    }
    if (filter === 'unread') {
      list = list.filter((c) => c.unread > 0);
    }
    return list;
  }, [conversations, deferredSearch, filter, settings.blocklist]);

  const convListRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const convVirtualizer = useVirtualizer({
    count: filteredConversations.length,
    getScrollElement: () => convListRef.current,
    estimateSize: () => 56,
    overscan: 8,
  });

  const selectedConv = useMemo(() => {
    if (!selectedKey) return null;
    return conversations.find((c) => getConversationKey(c) === selectedKey) || null;
  }, [conversations, selectedKey]);

  const visibleMessages = useMemo(() => {
    if (!selectedConv) return [];
    return selectedConv.messages.slice(0, page * PAGE_SIZE);
  }, [selectedConv, page]);

  const groupedVisible = useMemo(() => {
    const reversed = visibleMessages.slice().reverse();
    const groups: { day: string; items: SmsMessage[] }[] = [];
    let currentDay = '';
    for (const msg of reversed) {
      const day = dayLabel(msg.date);
      if (day !== currentDay) {
        groups.push({ day, items: [msg] });
        currentDay = day;
      } else {
        groups[groups.length - 1].items.push(msg);
      }
    }
    return groups;
  }, [visibleMessages]);

  useEffect(() => {
    if (!selectedConv || selectedConv.threadId == null) return;
    if (selectedConv.unread === 0) return;
    const key = getConversationKey(selectedConv);

    const unreadSnapshot = `${key}:${selectedConv.unread}`;
    if (markedThreadRef.current.has(unreadSnapshot)) return;
    markedThreadRef.current.add(unreadSnapshot);

    if (markedThreadRef.current.size > 200) {
      const firstKey = markedThreadRef.current.values().next().value;
      if (firstKey) markedThreadRef.current.delete(firstKey);
    }
    send('sms', 'mark_read', { threadId: selectedConv.threadId }).catch(() => {
      markedThreadRef.current.delete(unreadSnapshot);
    });
  }, [selectedConv, send]);

  const sendingRef = useRef(false);

  const validatePhone = (phone: string): string | null => {
    const trimmed = phone.trim();
    if (!trimmed) return 'Phone number is required';

    if (!/^\+?[\d\s\-()]{5,20}$/.test(trimmed)) {
      return 'Enter a valid phone number (digits, spaces, +, -, parentheses)';
    }
    return null;
  };

  const handleSend = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (sendingRef.current) return;
      const phone = (selectedConv?.address || '').trim();
      const msg = replyText.trim();
      if (!phone || !msg) return;

      const phoneErr = validatePhone(phone);
      if (phoneErr) {
        setLocalError(phoneErr);
        return;
      }
      sendingRef.current = true;
      setSending(true);
      setLocalError(null);
      try {
        await send('sms', 'send', { phone, message: msg });
        setReplyText('');
      } catch (err: unknown) {
        setLocalError(err instanceof Error ? err.message : 'Failed to send SMS');
      }
      sendingRef.current = false;
      setSending(false);
    },
    [send, selectedConv, replyText],
  );

  const handleReplyKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();

        if (!sendingRef.current && replyText.trim() && online) {
          handleSend(e as unknown as React.FormEvent);
        }
      }
    },
    [handleSend, replyText, online],
  );

  const handleComposeSend = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (sendingRef.current) return;
      const phone = composePhone.trim();
      const msg = composeMessage.trim();
      if (!phone || !msg) return;

      const phoneErr = validatePhone(phone);
      if (phoneErr) {
        setLocalError(phoneErr);
        return;
      }
      sendingRef.current = true;
      setSending(true);
      setLocalError(null);
      try {
        await send('sms', 'send', { phone, message: msg });
        setComposePhone('');
        setComposeMessage('');
        setModal('none');
      } catch (err: unknown) {
        setLocalError(err instanceof Error ? err.message : 'Failed to send SMS');
      }
      sendingRef.current = false;
      setSending(false);
    },
    [send, composePhone, composeMessage],
  );

  const deleteConversation = useCallback(async () => {
    if (!selectedConv) return;
    const threadId = selectedConv.threadId;
    if (threadId == null) return;
    try {
      await send('sms', 'delete', { threadId });
    } catch {}
    setModal('none');
  }, [send, selectedConv]);

  const deleteMessage = useCallback(async () => {
    if (!targetMessage) return;
    const messageId = targetMessage.id;
    if (messageId == null) return;
    try {
      await send('sms', 'delete', { messageId });
    } catch {}
    setModal('none');
    setTargetMessage(null);
  }, [send, targetMessage]);

  const copyMessage = useCallback(async (msg: SmsMessage) => {
    try {
      await navigator.clipboard.writeText(msg.body || '');
      toast.success('Message copied');
    } catch {}
  }, []);

  const markAllRead = useCallback(async () => {
    const unreadThreads = conversations.filter((c) => c.unread > 0 && c.threadId != null);
    if (unreadThreads.length === 0) return;

    const results = await Promise.allSettled(
      unreadThreads.map((conv) => send('sms', 'mark_read', { threadId: conv.threadId })),
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    if (failed === 0) {
      toast.success(`Marked ${succeeded} conversation${succeeded === 1 ? '' : 's'} as read`);
    } else if (succeeded === 0) {
      toast.error('Mark-as-read failed', `Couldn't mark any of the ${failed} conversations.`);
    } else {
      toast.warning('Partial mark-as-read', `${succeeded} succeeded, ${failed} failed.`);
    }
  }, [conversations, send]);

  const replySegments = smsSegments(replyText);
  const composeSegments = smsSegments(composeMessage);

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  subtitleParts.push(`${conversations.length} conversations`);
  subtitleParts.push(`${smsList.length} messages`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  const dataActions = buildDataActions({ data: smsList, exportPrefix: 'sms', onClear: clearData });

  const allSmsActions = useMemo(
    () => [
      ...dataActions.slice(0, -1),
      {
        label: 'Templates',
        icon: FileText,
        onClick: () => setModal('templates'),
      },
      {
        label: 'Schedule SMS',
        icon: Clock,
        onClick: () => setModal('schedule'),
        disabled: !online,
      },
      {
        label: 'Settings',
        icon: Settings,
        onClick: () => setModal('settings'),
      },
      dataActions[dataActions.length - 1],
    ],
    [dataActions, online],
  );

  const unreadCount = conversations.reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="SMS Messages"
        subtitle={subtitle}
        actions={[
          { label: 'Compose', icon: Pencil, onClick: () => setModal('compose'), disabled: !online, variant: 'outline' },
          { label: 'Fetch', icon: MessageSquare, onClick: fetchSms, disabled: loading || commandStatus === 'sending' },
        ]}
        moreActions={<DataActionsMenu actions={allSmsActions} disabled={loading} />}
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {(error || localError) && <ErrorAlert message={localError || error!} onRetry={refresh} />}

      {loading && !error ? (
        <LoadingSkeleton rows={6} />
      ) : smsList.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No SMS messages"
          description="Click Fetch to retrieve messages"
          action={{
            label: 'Fetch SMS',
            onClick: fetchSms,
            disabled: loading || commandStatus === 'sending',
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="flex" style={{ minHeight: '500px' }}>
            <div
              className={cn(
                'flex-col gap-1 border-r border-hairline bg-inset/40',
                selectedConv ? 'hidden md:flex w-72' : 'flex flex-1',
              )}
            >
              <div className="border-b border-hairline p-3 space-y-2.5">
                <div className="relative">
                  <Input
                    placeholder="Search conversations..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Tabs>
                    <TabsList variant="pill">
                      {(['all', 'unread'] as const).map((f) => (
                        <TabsTrigger
                          key={f}
                          variant="pill"
                          active={filter === f}
                          onClick={() => setFilter(f)}
                          className="capitalize"
                        >
                          {f}
                          {f === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                  {unreadCount > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[11px] px-2 shrink-0"
                      onClick={markAllRead}
                      disabled={!online || commandStatus === 'sending'}
                    >
                      <CheckCheck className="h-3 w-3" /> Mark all
                    </Button>
                  )}
                </div>
              </div>
              <div ref={convListRef} className="flex-1 overflow-y-auto p-1.5">
                {filteredConversations.length === 0 ? (
                  <div className="text-center text-xs text-muted-foreground py-8">No conversations found</div>
                ) : (
                  <div style={{ height: `${convVirtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}>
                    {convVirtualizer.getVirtualItems().map((virtualItem) => {
                      const conv = filteredConversations[virtualItem.index];
                      const key = getConversationKey(conv);
                      const isSelected = selectedKey === key;
                      const isReceived = conv.lastMessage.type === 1;
                      const hasUnread = conv.unread > 0;
                      return (
                        <div
                          key={key}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${virtualItem.start}px)`,
                          }}
                          onClick={() => {
                            setSelectedKey(key);
                            setPage(1);
                          }}
                          data-tooltip={hasUnread ? `${conv.unread} unread` : undefined}
                          className={cn(
                            'group rounded-md px-2.5 py-2 cursor-pointer transition-colors border border-transparent',
                            isSelected ? 'bg-primary/10 border-primary/30 shadow-elevation-1' : 'hover:bg-muted/60',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={cn('text-sm truncate', hasUnread ? 'font-semibold' : 'font-medium')}>
                              {displayAddress(conv) || 'Unknown'}
                            </span>
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap tabular-nums">
                              {formatDate(conv.lastMessage.date)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span
                              className={cn(
                                'text-xs truncate flex-1',
                                isReceived ? 'text-muted-foreground' : 'text-primary/70',
                                hasUnread && 'font-medium',
                              )}
                            >
                              {isReceived ? '' : 'You: '}
                              {conv.lastMessage.body || '(empty)'}
                            </span>
                            {hasUnread && (
                              <Badge variant="default" className="text-[9px] px-1.5 py-0 shrink-0 tabular-nums">
                                {conv.unread}
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {selectedConv ? (
              <div className="flex-1 flex flex-col min-w-0">
                <div className="flex items-center gap-2 px-4 py-3 border-b border-hairline">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="md:hidden"
                    onClick={() => setSelectedKey(null)}
                    data-tooltip="Back"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{displayAddress(selectedConv) || 'Unknown'}</div>
                    <div className="text-[11px] text-muted-foreground truncate font-mono">
                      {selectedConv.address}
                      {selectedConv.threadId != null ? ` · ${selectedConv.messages.length} messages` : ''}
                    </div>
                  </div>
                  <DropdownMenu
                    align="end"
                    trigger={
                      <Button variant="ghost" size="icon-sm" disabled={!online} data-tooltip="More">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    }
                  >
                    <DropdownMenuItem
                      destructive
                      icon={Trash2}
                      disabled={selectedConv.threadId == null}
                      onClick={() => setModal('delete')}
                    >
                      Delete Thread
                    </DropdownMenuItem>
                  </DropdownMenu>
                </div>

                <div
                  className={cn(
                    'flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-inset/20',
                    selectedConv.messages.length > 500 &&
                      '[&>*]:content-visibility-auto [&>*]:[contain-intrinsic-size:60px]',
                  )}
                  style={
                    selectedConv.messages.length > 500
                      ? ({ contentVisibility: 'auto' } as React.CSSProperties)
                      : undefined
                  }
                >
                  <LoadMoreButton
                    visible={visibleMessages.length}
                    total={selectedConv.messages.length}
                    onLoadMore={() => setPage((p) => p + 1)}
                  />
                  {groupedVisible.map((group, gi) => (
                    <div key={`${group.day}-${gi}`} className="space-y-2">
                      <div className="text-center">
                        <span className="text-[10px] text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-full">
                          {group.day}
                        </span>
                      </div>
                      {group.items.map((msg, i) => (
                        <MessageBubble
                          key={msg.id != null ? `m-${msg.id}` : `m-${msg.date}-${i}`}
                          msg={msg}
                          onCopy={copyMessage}
                          onDelete={(m) => {
                            setTargetMessage(m);
                            setModal('deleteMsg');
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSend} className="border-t border-hairline p-3 space-y-1.5 bg-card">
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Message..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={handleReplyKeyDown}
                      className="h-9 text-sm flex-1"
                      disabled={sending || !online}
                      maxLength={918}
                    />
                    <Button type="submit" size="sm" disabled={sending || !replyText.trim() || !online}>
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </div>
                  {replySegments.chars > 0 && (
                    <div className="text-[10px] text-muted-foreground text-right tabular-nums">
                      {replySegments.chars} / {replySegments.segments} SMS
                      {replySegments.segments > 1 ? ' (multipart)' : ''}
                      {replySegments.encoding === 'UCS-2' && <span className="text-amber-500"> · UCS-2</span>}
                    </div>
                  )}
                </form>
              </div>
            ) : (
              <div className="hidden md:flex flex-1 items-center justify-center bg-inset/20">
                <div className="text-center text-muted-foreground animate-in">
                  <div className="relative mb-3 inline-block">
                    <div
                      className="absolute inset-0 rounded-full bg-primary/15 blur-xl animate-pulse-soft"
                      aria-hidden="true"
                    />
                    <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-hairline bg-card shadow-elevation-1">
                      <MessageSquare className="h-6 w-6 text-muted-foreground/60" />
                    </div>
                  </div>
                  <p className="text-sm font-medium text-foreground">Select a conversation</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Pick a thread on the left to read it</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setModal('compose')}
                    disabled={!online}
                  >
                    <Pencil className="h-3.5 w-3.5" /> New Message
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      <Dialog open={modal === 'delete'} onOpenChange={(o) => !o && setModal('none')} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base">
              Delete conversation with {displayAddress(selectedConv ?? { address: '' })}?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              {selectedConv?.messages.length ?? 0} message{(selectedConv?.messages.length ?? 0) === 1 ? '' : 's'} will
              be permanently deleted from the device.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteConversation}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'deleteMsg'} onOpenChange={(o) => !o && setModal('none')} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base">Delete this message?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground truncate">"{targetMessage?.body || ''}"</p>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setTargetMessage(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteMessage}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'compose'} onOpenChange={(o) => !o && setModal('none')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" /> New Message
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleComposeSend}>
            <DialogBody className="space-y-3">
              <Input
                placeholder="Phone number..."
                value={composePhone}
                onChange={(e) => setComposePhone(e.target.value)}
                className="h-9 text-sm font-mono"
                disabled={sending || !online}
                autoFocus
              />
              <Textarea
                placeholder="Type a message..."
                value={composeMessage}
                onChange={(e) => setComposeMessage(e.target.value)}
                className="min-h-[100px]"
                disabled={sending || !online}
                maxLength={918}
              />
              {composeSegments.chars > 0 && (
                <div className="text-[10px] text-muted-foreground text-right tabular-nums">
                  {composeSegments.chars} / {composeSegments.segments} SMS
                  {composeSegments.segments > 1 ? ' (multipart)' : ''}
                  {composeSegments.encoding === 'UCS-2' && <span className="text-amber-500"> · UCS-2</span>}
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => {
                  setModal('none');
                  setComposePhone('');
                  setComposeMessage('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={sending || !composePhone.trim() || !composeMessage.trim() || !online}
              >
                <Send className="h-3.5 w-3.5" /> Send
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {}
      <SettingsDialog
        open={modal === 'settings'}
        onClose={() => setModal('none')}
        settings={settings}
        onAddTemplate={addTemplate}
        onRemoveTemplate={removeTemplate}
        onAddKeyword={addKeyword}
        onRemoveKeyword={removeKeyword}
        onAddBlocked={addBlocked}
        onRemoveBlocked={removeBlocked}
        onUpdateForwarding={updateForwarding}
      />

      {}
      <Dialog open={modal === 'templates'} onOpenChange={(o) => !o && setModal('none')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" /> SMS Templates
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {settings.templates.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No templates yet, add one to reuse text when writing a message.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {settings.templates.map((t) => (
                  <div
                    key={t}
                    className="flex items-start gap-2 p-2 rounded-md border border-hairline bg-inset/40 group"
                  >
                    <span className="text-sm flex-1 whitespace-pre-wrap break-words">{t}</span>
                    <div className="flex gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-6 w-6"
                        onClick={() => {
                          setReplyText(t);
                          setModal('none');
                        }}
                        data-tooltip="Insert into reply"
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-6 w-6"
                        onClick={() => removeTemplate(t)}
                        data-tooltip="Delete template"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <TemplateInput
              onAdd={(text) => {
                addTemplate(text);
              }}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog open={modal === 'schedule'} onOpenChange={(o) => !o && setModal('none')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" /> Scheduled SMS
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <ScheduleForm
              onSchedule={(phone, message, sendAt) => {
                schedule(phone, message, sendAt);
                toast.success(`SMS scheduled for ${new Date(sendAt).toLocaleString()}`);
                setModal('none');
              }}
              defaultPhone={selectedConv?.address ?? ''}
            />
            {scheduled.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pending</div>
                {scheduled
                  .filter((s) => s.status === 'pending')
                  .map((s) => (
                    <div key={s.id} className="flex items-center gap-2 p-2 rounded-md border border-hairline text-xs">
                      <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-mono truncate">{s.phone}</div>
                        <div className="text-muted-foreground truncate">{s.message}</div>
                        <div className="text-[10px] text-muted-foreground">{new Date(s.sendAt).toLocaleString()}</div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-6 w-6 shrink-0"
                        onClick={() => cancelScheduled(s.id)}
                        data-tooltip="Cancel"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setModal('none')}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface MessageBubbleProps {
  msg: SmsMessage;
  onCopy: (msg: SmsMessage) => void;
  onDelete: (msg: SmsMessage) => void;
}

export const MessageBubble = memo(function MessageBubble({ msg, onCopy, onDelete }: MessageBubbleProps) {
  const isSent = msg.type === 2;

  const status = !isSent ? null : msg.read === '1' && msg.seen === '1' ? 'read' : msg.read === '1' ? 'sent' : 'pending';
  return (
    <div className={cn('flex group', isSent ? 'justify-end' : 'justify-start')}>
      <DropdownMenu
        align={isSent ? 'end' : 'start'}
        trigger={
          <div
            className={cn(
              'max-w-[75%] rounded-2xl px-3 py-1.5 text-xs cursor-pointer transition-colors',
              isSent
                ? 'bg-primary text-primary-foreground rounded-br-sm'
                : 'bg-card border border-hairline rounded-bl-sm',
            )}
          >
            <div className="break-words whitespace-pre-wrap">{msg.body || '(empty)'}</div>
            <div
              className={cn(
                'flex items-center gap-1 mt-0.5 tabular-nums',
                isSent ? 'text-primary-foreground/60' : 'text-muted-foreground/60',
              )}
              title={formatFullDate(msg.date)}
            >
              <span>{formatTimeOnly(msg.date)}</span>
              {status === 'pending' && <span className="text-[8px] opacity-60">⏱</span>}
              {status === 'sent' && <span className="text-[8px] opacity-80">✓</span>}
              {status === 'read' && <span className="text-[8px] opacity-80">✓✓</span>}
            </div>
          </div>
        }
      >
        <DropdownMenuItem icon={Copy} onClick={() => onCopy(msg)}>
          Copy
        </DropdownMenuItem>
        <DropdownMenuItem destructive icon={Trash2} disabled={msg.id == null} onClick={() => onDelete(msg)}>
          Delete
        </DropdownMenuItem>
      </DropdownMenu>
    </div>
  );
});

function TemplateInput({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="flex gap-1.5">
      <Input
        placeholder="New template text..."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            e.preventDefault();
            onAdd(text);
            setText('');
          }
        }}
        className="h-8 text-xs flex-1"
      />
      <Button
        variant="outline"
        size="sm"
        className="h-8 px-2"
        disabled={!text.trim()}
        onClick={() => {
          if (text.trim()) {
            onAdd(text);
            setText('');
          }
        }}
      >
        <Plus className="h-3 w-3" />
      </Button>
    </div>
  );
}

function ScheduleForm({
  onSchedule,
  defaultPhone,
}: {
  onSchedule: (phone: string, message: string, sendAt: number) => void;
  defaultPhone: string;
}) {
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState('');
  const [datetime, setDatetime] = useState(() => {
    const d = new Date(Date.now() + 5 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  return (
    <div className="space-y-2">
      <Input
        placeholder="Phone number..."
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className="h-9 text-sm font-mono"
      />
      <Textarea
        placeholder="Message..."
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="min-h-[60px] text-sm"
        maxLength={918}
      />
      <div className="flex gap-2">
        <Input
          type="datetime-local"
          value={datetime}
          onChange={(e) => setDatetime(e.target.value)}
          className="h-9 text-sm flex-1"
        />
        <Button
          size="sm"
          disabled={!phone.trim() || !message.trim() || !datetime}
          onClick={() => {
            const sendAt = new Date(datetime).getTime();
            if (Number.isFinite(sendAt) && sendAt > Date.now()) {
              onSchedule(phone.trim(), message.trim(), sendAt);
            }
          }}
        >
          <Clock className="h-3.5 w-3.5" /> Schedule
        </Button>
      </div>
    </div>
  );
}

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: import('@/hooks/useSmsSettings').SmsSettings;
  onAddTemplate: (t: string) => void;
  onRemoveTemplate: (t: string) => void;
  onAddKeyword: (k: string) => void;
  onRemoveKeyword: (k: string) => void;
  onAddBlocked: (n: string) => void;
  onRemoveBlocked: (n: string) => void;
  onUpdateForwarding: (patch: Partial<import('@/hooks/useSmsSettings').SmsSettings['forwarding']>) => void;
}

function SettingsDialog({
  open,
  onClose,
  settings,
  onAddTemplate,
  onRemoveTemplate,
  onAddKeyword,
  onRemoveKeyword,
  onAddBlocked,
  onRemoveBlocked,
  onUpdateForwarding,
}: SettingsDialogProps) {
  const [newKeyword, setNewKeyword] = useState('');
  const [newBlocked, setNewBlocked] = useState('');
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} size="lg">
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            <Settings className="h-4 w-4 text-primary" /> SMS Settings
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="max-h-[60vh] overflow-y-auto space-y-4">
          {}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground flex items-center gap-1">
              <FileText className="h-3 w-3" /> Templates ({settings.templates.length})
            </div>
            {settings.templates.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {settings.templates.map((t) => (
                  <Badge key={t} variant="secondary" className="text-[10px] gap-1 pr-1 max-w-[200px]">
                    <span className="truncate">{t}</span>
                    <button
                      onClick={() => onRemoveTemplate(t)}
                      className="transition-colors hover:text-destructive"
                      aria-label="Remove template"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            <TemplateInput onAdd={onAddTemplate} />
          </div>

          {}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground flex items-center gap-1">
              <Bell className="h-3 w-3" /> Keyword Alerts ({settings.keywordAlerts.length})
            </div>
            <p className="text-[11px] text-muted-foreground">
              Shows a toast when an SMS contains one of these keywords.
            </p>
            {settings.keywordAlerts.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {settings.keywordAlerts.map((k) => (
                  <Badge key={k} variant="warning" className="text-[10px] gap-1 pr-1">
                    {k}
                    <button
                      onClick={() => onRemoveKeyword(k)}
                      className="transition-colors hover:text-destructive"
                      aria-label="Remove keyword"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            <div className="flex gap-1.5">
              <Input
                placeholder="Add keyword..."
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newKeyword.trim()) {
                    e.preventDefault();
                    onAddKeyword(newKeyword);
                    setNewKeyword('');
                  }
                }}
                className="h-8 text-xs flex-1"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2"
                disabled={!newKeyword.trim()}
                onClick={() => {
                  if (newKeyword.trim()) {
                    onAddKeyword(newKeyword);
                    setNewKeyword('');
                  }
                }}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground flex items-center gap-1">
              <Shield className="h-3 w-3" /> Blocklist ({settings.blocklist.length})
            </div>
            <p className="text-[11px] text-muted-foreground">
              Hides SMS from these numbers in the panel, matched on the last 9 digits.
            </p>
            {settings.blocklist.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {settings.blocklist.map((n) => (
                  <Badge key={n} variant="destructive" className="text-[10px] gap-1 pr-1 font-mono">
                    {n}
                    <button
                      onClick={() => onRemoveBlocked(n)}
                      className="transition-colors hover:text-foreground"
                      aria-label="Remove blocked number"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            <div className="flex gap-1.5">
              <Input
                placeholder="Add number to block..."
                value={newBlocked}
                onChange={(e) => setNewBlocked(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newBlocked.trim()) {
                    e.preventDefault();
                    onAddBlocked(newBlocked);
                    setNewBlocked('');
                  }
                }}
                className="h-8 text-xs flex-1 font-mono"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2"
                disabled={!newBlocked.trim()}
                onClick={() => {
                  if (newBlocked.trim()) {
                    onAddBlocked(newBlocked);
                    setNewBlocked('');
                  }
                }}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground flex items-center gap-1">
              <Forward className="h-3 w-3" /> Forwarding
            </div>
            <p className="text-[11px] text-muted-foreground">
              Sends incoming SMS to a webhook or phone number, through the device.
            </p>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={settings.forwarding.enabled}
                onChange={(e) => onUpdateForwarding({ enabled: e.target.checked })}
                className="rounded"
              />
              Enable forwarding
            </label>
            <Input
              placeholder="https://"
              value={settings.forwarding.webhookUrl}
              onChange={(e) => onUpdateForwarding({ webhookUrl: e.target.value })}
              className="h-8 text-xs font-mono"
              disabled={!settings.forwarding.enabled}
            />
            <Input
              placeholder="Phone number"
              value={settings.forwarding.forwardToNumber}
              onChange={(e) => onUpdateForwarding({ forwardToNumber: e.target.value })}
              className="h-8 text-xs font-mono"
              disabled={!settings.forwarding.enabled}
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
