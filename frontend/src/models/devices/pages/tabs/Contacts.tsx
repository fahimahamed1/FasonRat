import { useState, useCallback, useEffect, useMemo, memo, useRef } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import type { DeviceOutletContext, ContactEntry } from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useContactTags } from '@/hooks/useContactTags';
import {
  DevicePageHeader,
  SectionCard,
  EmptyState,
  ErrorAlert,
  LoadingSkeleton,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildDataActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/toast-store';
import {
  Users,
  MoreVertical,
  Trash2,
  Plus,
  Copy,
  MessageSquare,
  Mail,
  UserPlus,
  Phone,
  ArrowLeft,
  Pencil,
  Search,
  CheckSquare,
  Upload,
  FileText,
} from 'lucide-react';
import { cn, timeAgo } from '@/shared/utils';

interface ContactsPayload {
  action: string;
  contacts?: ContactEntry[];
  contactId?: number;
  name?: string;
  photoUri?: string;
  deleted?: boolean;
  updated?: boolean;
  cleared?: boolean;
  deletedCount?: number;
  added?: boolean;
  success?: boolean;
  error?: string;

  originalAction?: string;
  number?: string;
  email?: string;

  nameProvided?: boolean;
  numberProvided?: boolean;
  emailProvided?: boolean;
}

type FilterKey = 'all' | 'mobile' | 'home' | 'work' | 'other';

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'home', label: 'Home' },
  { value: 'work', label: 'Work' },
  { value: 'other', label: 'Other' },
];

const TYPE_LABELS: Record<number, string> = {
  1: 'Home',
  2: 'Mobile',
  3: 'Work',
  4: 'Fax Work',
  5: 'Fax Home',
  6: 'Pager',
  7: 'Other',
  8: 'Callback',
  9: 'Car',
  10: 'Company Main',
  11: 'ISDN',
  12: 'Main',
  13: 'Other Fax',
  14: 'Radio',
  15: 'Telex',
  16: 'TTY TDD',
  17: 'Unit Mobile',
  18: 'Work Mobile',
  19: 'Work Pager',
  20: 'Assistant',
  21: 'MMS',
};

const AVATAR_HUES = [
  'bg-primary/10 text-primary',
  'bg-success/10 text-success',
  'bg-warning/10 text-warning',
  'bg-live/10 text-live',
  'bg-destructive/10 text-destructive',
];

function typeLabel(type?: number): string {
  if (type == null) return '-';
  return TYPE_LABELS[type] || `Type ${type}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_HUES[Math.abs(hash) % AVATAR_HUES.length];
}

function typeBadgeVariant(type?: number): 'success' | 'default' | 'warning' | 'outline' {
  if (type === 1) return 'success';
  if (type === 2) return 'default';
  if (type === 3) return 'warning';
  return 'outline';
}

function getFilterType(contact: ContactEntry): FilterKey {
  if (contact.numbers && contact.numbers.length > 0) {
    const types = new Set(contact.numbers.map((n) => n.type));
    if (types.has(2)) return 'mobile';
    if (types.has(1)) return 'home';
    if (types.has(3)) return 'work';
    return 'other';
  }
  if (contact.type === 2) return 'mobile';
  if (contact.type === 1) return 'home';
  if (contact.type === 3) return 'work';
  return 'other';
}

function getAllNumbers(c: ContactEntry): { number: string; type: number }[] {
  if (c.numbers && c.numbers.length > 0) return c.numbers;
  return c.number ? [{ number: c.number, type: c.type ?? 0 }] : [];
}

function getAllEmails(c: ContactEntry): string[] {
  if (c.emails && c.emails.length > 0) return c.emails;
  return c.email ? [c.email] : [];
}

const PAGE_SIZE = 50;
const VIRTUALIZE_THRESHOLD = 500;

export default function ContactsPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const deferredSearch = useDebouncedValue(search, 250);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'none' | 'delete' | 'add' | 'edit' | 'detail' | 'clearAll' | 'bulkDelete'>('none');
  const [selected, setSelected] = useState<ContactEntry | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkMode, setBulkMode] = useState(false);
  const [addName, setAddName] = useState('');
  const [addNumber, setAddNumber] = useState('');
  const [addEmail, setAddEmail] = useState('');

  const { getTags, addTag, removeTag, allTags, contactsWithTag } = useContactTags(clientId);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [editContactId, setEditContactId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editNumber, setEditNumber] = useState('');
  const [editEmail, setEditEmail] = useState('');

  const {
    data: contacts,
    loading,
    error,
    refresh,
    lastUpdated,
    clearData,
    send,
    commandStatus,
    commandSummary,
  } = useDeviceData<ContactEntry[], ContactsPayload>({
    clientId,
    page: 'contacts',
    eventName: 'client:contacts',
    extractSnapshot: (d) => (Array.isArray(d.list) ? d.list : []),
    initialValue: [],

    skipRefreshOnActions: new Set(['list', 'delete', 'update', 'clear', 'add', 'error', 'new']),
    reducer: (s, p) => {
      if (p.action === 'list' && p.contacts) return p.contacts;
      if (p.action === 'delete' && p.success && p.contactId != null) {
        return s.filter((c) => c.contactId !== p.contactId);
      }
      if (p.action === 'update' && p.success && p.contactId != null) {
        return s.map((c) => {
          if (c.contactId !== p.contactId) return c;
          const next: ContactEntry = { ...c };
          if (p.nameProvided) {
            next.name = p.name ?? '';
          }
          if (p.numberProvided) {
            const newNumber = p.number ?? '';
            next.number = newNumber;
            const nums = c.numbers ? [...c.numbers] : [];
            if (newNumber === '') {
              if (nums.length > 0) nums.shift();
              next.numbers = nums;
            } else if (nums.length > 0) {
              nums[0] = { ...nums[0], number: newNumber };
              next.numbers = nums;
            } else {
              next.numbers = [{ number: newNumber, type: 2 }];
            }
          }
          if (p.emailProvided) {
            const newEmail = p.email ?? '';
            const emails = c.emails ? [...c.emails] : [];
            if (newEmail === '') {
              delete next.email;
              if (emails.length > 0) emails.shift();
              next.emails = emails;
            } else {
              next.email = newEmail;
              if (emails.length > 0) {
                emails[0] = newEmail;
                next.emails = emails;
              } else {
                next.emails = [newEmail];
              }
            }
          }
          return next;
        });
      }
      if (p.action === 'clear' && p.success) return [];
      if (p.action === 'add' && p.success && p.contactId != null && p.name != null) {
        const newContact: ContactEntry = {
          name: p.name,
          number: p.number ?? '',
          email: p.email,
          contactId: p.contactId,
          numbers: p.number ? [{ number: p.number, type: 2 }] : [],
          emails: p.email ? [p.email] : [],
        };
        return [newContact, ...s];
      }
      return s;
    },
  });

  const fetchContacts = useCallback(async () => {
    try {
      await send('contacts', 'list', { limit: 2000 });
    } catch {}
  }, [send]);

  useAutoFetch({ hasData: contacts.length > 0, commandStatus, fetchFn: fetchContacts });

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchContacts();
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchContacts]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:contacts',
      (cid: string, p: ContactsPayload) => {
        if (cid !== clientId) return;
        if (p.action === 'error') {
          const msg =
            p.error ||
            (p.originalAction === 'add'
              ? 'Failed to add contact on device'
              : p.originalAction === 'update'
                ? 'Failed to update contact on device'
                : p.originalAction === 'delete'
                  ? 'Failed to delete contact on device'
                  : p.originalAction === 'clear'
                    ? 'Failed to clear contacts on device'
                    : 'Contacts command failed');
          toast.error(msg);
        }
        if (p.action === 'delete') {
          if (p.success) {
            toast.success('Contact deleted');
            setSelected(null);
          } else toast.error('Delete failed', p.error || 'The device rejected the deletion.');
        }
        if (p.action === 'add') {
          if (p.success) {
            toast.success('Contact added');
            setModal('none');
            setAddName('');
            setAddNumber('');
            setAddEmail('');
          } else toast.error('Add failed', p.error || 'The device rejected the new contact.');
        }
        if (p.action === 'update') {
          if (p.success) {
            toast.success('Contact updated');
            setModal('none');
            setSelected(null);
          } else toast.error('Update failed', p.error || 'The device rejected the update.');
        }
        if (p.action === 'clear') {
          if (p.success) toast.success(`Cleared ${p.deletedCount ?? 'all'} contacts from device`);
          else toast.error('Clear failed', p.error || 'The device rejected the clear.');
        }
        if (p.action === 'new' && p.contactId != null) {
          toast.info(`New contact added on device: ${p.name || `#${p.contactId}`}`);
        }
      },
      clientId,
    );
    return unsub;
  }, [clientId]);

  const filtered = useMemo(() => {
    let list = contacts;
    if (filter !== 'all') list = list.filter((c) => getFilterType(c) === filter);
    if (tagFilter) {
      const ids = contactsWithTag(tagFilter);
      list = list.filter((c) => c.contactId != null && ids.has(c.contactId));
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.number.includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.numbers || []).some((n) => n.number.includes(q)) ||
          (c.emails || []).some((e) => e.toLowerCase().includes(q)),
      );
    }
    return list;
  }, [contacts, filter, tagFilter, contactsWithTag, deferredSearch]);

  const visible = useMemo(() => filtered.slice(0, page * PAGE_SIZE), [filtered, page]);
  const hasMore = visible.length < filtered.length;

  const shouldVirtualize = filtered.length > VIRTUALIZE_THRESHOLD;

  const grouped = useMemo(() => {
    const groups = new Map<string, ContactEntry[]>();
    for (const c of visible) {
      const letter = (c.name?.[0] || '#').toUpperCase();
      const key = /[A-Z]/.test(letter) ? letter : '#';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(c);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  const deleteContact = useCallback(async () => {
    if (!selected || selected.contactId == null) return;
    try {
      await send('contacts', 'delete', { contactId: selected.contactId });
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
        if (c.contactId != null) next.add(c.contactId);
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
        await send('contacts', 'delete', { contactId: id });
        okCount++;
      } catch {
        failCount++;
      }
    }
    if (okCount > 0) toast.success(`Deleted ${okCount} contact${okCount === 1 ? '' : 's'}`);
    if (failCount > 0) toast.error(`Failed to delete ${failCount} contact${failCount === 1 ? '' : 's'}`);
    setModal('none');
    setSelectedIds(new Set());
    setBulkMode(false);
  }, [send, selectedIds]);

  const addContact = useCallback(async () => {
    if (!addName && !addNumber) return;

    if (addNumber && !/^[\d\s+\-*#()]{3,20}$/.test(addNumber.trim())) {
      toast.error('Invalid phone', 'Use digits, spaces, +, -, *, #');
      return;
    }
    if (addEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addEmail.trim())) {
      toast.error('Invalid email', 'Enter a valid email address');
      return;
    }
    try {
      await send('contacts', 'add', { name: addName, number: addNumber, email: addEmail });
      toast.success('Contact added');
    } catch (err: unknown) {
      toast.error('Failed to add contact', err instanceof Error ? err.message : undefined);
    }
  }, [send, addName, addNumber, addEmail]);

  const openEditDialog = useCallback((c: ContactEntry) => {
    setEditContactId(c.contactId ?? null);
    setEditName(c.name || '');
    setEditNumber(c.number || '');
    setEditEmail(c.email || '');
    setModal('edit');
  }, []);

  const editContact = useCallback(async () => {
    if (editContactId == null) return;
    if (!editName && !editNumber) return;

    if (editNumber && !/^[\d\s+\-*#()]{3,20}$/.test(editNumber.trim())) {
      toast.error('Invalid phone', 'Use digits, spaces, +, -, *, #');
      return;
    }
    if (editEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
      toast.error('Invalid email', 'Enter a valid email address');
      return;
    }
    try {
      await send('contacts', 'update', {
        contactId: editContactId,
        name: editName,
        number: editNumber,
        email: editEmail,
      });
    } catch {}
  }, [send, editContactId, editName, editNumber, editEmail]);

  const clearAllOnDevice = useCallback(async () => {
    try {
      await send('contacts', 'clear');
    } catch {}
    setModal('none');
  }, [send]);

  const copyText = useCallback((text: string, label: string = 'Copied') => {
    navigator.clipboard.writeText(text).catch(() => {});
    toast.success(label);
  }, []);

  const sendSMS = useCallback(
    (number: string) => {
      setModal('none');
      navigate(`/device/${clientId}/sms?phone=${encodeURIComponent(number)}`);
    },
    [navigate, clientId],
  );

  const duplicateGroups = useMemo(() => {
    const normalize = (n: string): string => {
      const digits = n.replace(/\D/g, '');

      return digits.length >= 9 ? digits.slice(-9) : digits;
    };
    const byKey = new Map<string, ContactEntry[]>();
    for (const c of contacts) {
      const allNumbers = getAllNumbers(c);
      if (allNumbers.length === 0) continue;

      const key = normalize(allNumbers[0].number);
      if (!key) continue;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(c);
    }

    return Array.from(byKey.values()).filter((g) => g.length > 1);
  }, [contacts]);

  const [showDuplicates, setShowDuplicates] = useState(false);

  const dialNumber = useCallback(
    async (number: string) => {
      try {
        await send('calls', 'dial', { number });
      } catch {
        toast.error('Failed to dial, check the device:calls permission');
      }
    },
    [send],
  );

  const [importing, setImporting] = useState(false);

  const importCsv = useCallback(
    async (file: File) => {
      setImporting(true);
      try {
        const text = await file.text();
        const { parseCSVWithHeaders, pickField } = await import('@/shared/utils/csv');
        const { rows } = parseCSVWithHeaders(text);
        if (rows.length === 0) {
          toast.error('CSV file is empty or has no data rows');
          return;
        }
        let okCount = 0;
        let failCount = 0;
        for (const row of rows) {
          const name = pickField(row, ['name', 'full_name', 'display_name', 'contact_name']);
          const number = pickField(row, ['number', 'phone', 'phone_number', 'mobile', 'tel']);
          const email = pickField(row, ['email', 'e-mail', 'email_address']);
          if (!name && !number) {
            failCount++;
            continue;
          }
          try {
            await send('contacts', 'add', { name, number, email });
            okCount++;
          } catch {
            failCount++;
          }
        }
        if (okCount > 0) toast.success(`Imported ${okCount} contact${okCount === 1 ? '' : 's'}`);
        if (failCount > 0)
          toast.error(`Skipped ${failCount} row${failCount === 1 ? '' : 's'} (missing name+number or failed)`);
      } catch {
        toast.error('Failed to read CSV file');
      } finally {
        setImporting(false);
      }
    },
    [send],
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) importCsv(file);

      e.target.value = '';
    },
    [importCsv],
  );

  const dataActions = buildDataActions({ data: contacts, exportPrefix: 'contacts', onClear: clearData });

  const allActions = useMemo(
    () => [
      ...dataActions.slice(0, -1),
      {
        label: 'Import CSV',
        icon: Upload,
        onClick: () => fileInputRef.current?.click(),
        disabled: !online || importing,
      },
      {
        label: 'Export PDF',
        icon: FileText,
        onClick: () =>
          import('@/shared/export-pdf').then(({ exportContactsPdf }) => exportContactsPdf(contacts, clientId)),
        disabled: contacts.length === 0,
      },
      {
        label: showDuplicates ? 'Hide Duplicates' : 'Find Duplicates',
        icon: Copy,
        onClick: () => setShowDuplicates((s) => !s),
        disabled: contacts.length === 0,
      },
      {
        label: 'Clear All on Device',
        icon: Trash2,
        onClick: () => setModal('clearAll'),
        variant: 'destructive' as const,
        disabled: !online || contacts.length === 0,
      },
      dataActions[dataActions.length - 1],
    ],
    [dataActions, online, contacts, importing, clientId, showDuplicates],
  );

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  subtitleParts.push(
    `${contacts.length} contacts${filtered.length !== contacts.length ? ` · ${filtered.length} filtered` : ''}`,
  );
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Contacts"
        subtitle={subtitle}
        actions={[
          {
            label: bulkMode ? 'Exit Select' : 'Select',
            icon: CheckSquare,
            onClick: () => {
              setBulkMode((b) => !b);
              if (bulkMode) clearSelection();
            },
            disabled: contacts.length === 0,
            variant: 'outline',
          },
          {
            label: 'Add',
            icon: UserPlus,
            onClick: () => {
              setAddName('');
              setAddNumber('');
              setAddEmail('');
              setModal('add');
            },
            disabled: !online,
            variant: 'outline',
          },
          { label: 'Fetch', icon: Users, onClick: fetchContacts, disabled: loading || commandStatus === 'sending' },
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
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No contacts"
          description="Click Fetch to retrieve contacts from device"
          action={{
            label: 'Fetch Contacts',
            onClick: fetchContacts,
            disabled: loading || commandStatus === 'sending',
            loading: commandStatus === 'sending',
          }}
        />
      ) : (
        <>
          <SectionCard>
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70" />
                <Input
                  placeholder="Search by name, number, or email..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                    clearSelection();
                  }}
                  className="h-8 pl-8 text-xs"
                  aria-label="Search contacts"
                />
              </div>
              <Tabs>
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
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              {}
              {allTags().length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground mr-1">Tags</span>
                  <button
                    className={cn(
                      'text-[10px] px-2 py-0.5 rounded-full border transition-colors',
                      tagFilter === null
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-hairline text-muted-foreground hover:border-primary/50',
                    )}
                    onClick={() => {
                      setTagFilter(null);
                      setPage(1);
                      clearSelection();
                    }}
                  >
                    All
                  </button>
                  {allTags().map((tag) => (
                    <button
                      key={tag}
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full border transition-colors',
                        tagFilter === tag
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-hairline text-muted-foreground hover:border-primary/50',
                      )}
                      onClick={() => {
                        setTagFilter(tagFilter === tag ? null : tag);
                        setPage(1);
                        clearSelection();
                      }}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>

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

          {showDuplicates && duplicateGroups.length > 0 && (
            <SectionCard>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Copy className="h-4 w-4 text-warning" />
                  <span className="text-sm font-medium">
                    {duplicateGroups.length} duplicate group{duplicateGroups.length === 1 ? '' : 's'} found
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs ml-auto"
                    onClick={() => setShowDuplicates(false)}
                  >
                    Hide
                  </Button>
                </div>
                {duplicateGroups.map((group, gi) => (
                  <div key={gi} className="border border-hairline rounded-md p-2 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Group {gi + 1} · {group.length} contacts share number ending in ...
                      {group[0].number.replace(/\D/g, '').slice(-4)}
                    </div>
                    {group.map((c) => (
                      <div key={c.contactId} className="flex items-center gap-2 text-xs">
                        <div
                          className={cn(
                            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-medium text-[10px]',
                            avatarColor(c.name),
                          )}
                        >
                          {getInitials(c.name)}
                        </div>
                        <span className="font-medium truncate flex-1">{c.name || 'Unknown'}</span>
                        <span className="font-mono text-muted-foreground">{c.number}</span>
                        {c.email && (
                          <span className="text-muted-foreground truncate hidden sm:inline">· {c.email}</span>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="h-6 w-6 shrink-0"
                          onClick={() => {
                            setSelected(c);
                            setModal('delete');
                          }}
                          disabled={!online || c.contactId == null}
                          data-tooltip="Delete this duplicate"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {showDuplicates && duplicateGroups.length === 0 && (
            <SectionCard>
              <div className="flex items-center gap-2 py-2">
                <CheckSquare className="h-4 w-4 text-success" />
                <span className="text-sm">No duplicates found, all numbers are unique.</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs ml-auto"
                  onClick={() => setShowDuplicates(false)}
                >
                  Hide
                </Button>
              </div>
            </SectionCard>
          )}

          {visible.length === 0 ? (
            <Card className="py-12">
              <div className="flex flex-col items-center justify-center text-center text-muted-foreground">
                <div className="relative mb-3 inline-block">
                  <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl" />
                  <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-hairline bg-card">
                    <Users className="h-5 w-5 text-muted-foreground/60" />
                  </div>
                </div>
                <p className="text-sm">No contacts match this filter</p>
              </div>
            </Card>
          ) : (
            <div className="space-y-1">
              {grouped.map(([letter, items]) => (
                <div key={letter}>
                  <div className="sticky top-0 z-10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 px-2 py-1.5">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                      {letter}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {items.map((c, i) => (
                      <ContactRow
                        key={`contact-${c.contactId ?? i}`}
                        contact={c}
                        online={online}
                        bulkMode={bulkMode}
                        selected={c.contactId != null && selectedIds.has(c.contactId)}
                        onToggleSelect={toggleSelect}
                        virtualized={shouldVirtualize}
                        onClick={() => {
                          setSelected(c);
                          setModal('detail');
                        }}
                        onDial={dialNumber}
                        onSendSMS={sendSMS}
                        onCopyText={copyText}
                        onEdit={openEditDialog}
                        onDelete={(cc) => {
                          setSelected(cc);
                          setModal('delete');
                        }}
                      />
                    ))}
                  </div>
                </div>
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
        open={modal === 'delete'}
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
            <DialogTitle className="text-base">Delete {selected?.name}?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">This contact is removed for good.</p>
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
            <Button variant="destructive" size="sm" onClick={deleteContact}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'add'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setAddName('');
            setAddNumber('');
            setAddEmail('');
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" /> Add Contact
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <Input
              placeholder="Name"
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              className="h-9"
              autoFocus
            />
            <Input
              placeholder="Phone number"
              value={addNumber}
              onChange={(e) => setAddNumber(e.target.value)}
              className="h-9 font-mono"
            />
            <Input
              placeholder="Email"
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              className="h-9"
            />
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setAddName('');
                setAddNumber('');
                setAddEmail('');
              }}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={addContact} disabled={!addName && !addNumber}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'detail'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setSelected(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-3">
              <div
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-medium text-sm',
                  selected ? avatarColor(selected.name) : '',
                )}
              >
                {selected ? getInitials(selected.name) : '?'}
              </div>
              <span className="truncate">{selected?.name || 'Unknown'}</span>
            </DialogTitle>
          </DialogHeader>
          {selected && (
            <DialogBody className="space-y-4">
              <div className="space-y-2">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                  Phone Numbers ({getAllNumbers(selected).length})
                </div>
                {getAllNumbers(selected).map((n, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2 rounded-md border border-hairline bg-inset/40 group"
                  >
                    <Phone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-sm truncate">{n.number}</div>
                      <Badge variant={typeBadgeVariant(n.type)} className="text-[9px] mt-0.5">
                        {typeLabel(n.type)}
                      </Badge>
                    </div>
                    <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => dialNumber(n.number)}
                        disabled={!online}
                        data-tooltip="Dial"
                      >
                        <Phone className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => sendSMS(n.number)}
                        disabled={!online}
                        data-tooltip="Send SMS"
                      >
                        <MessageSquare className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => copyText(n.number, 'Number copied')}
                        data-tooltip="Copy"
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {getAllEmails(selected).length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Emails ({getAllEmails(selected).length})
                  </div>
                  {getAllEmails(selected).map((email, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2 rounded-md border border-hairline bg-inset/40 group"
                    >
                      <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm truncate">{email}</div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => copyText(email, 'Email copied')}
                        data-tooltip="Copy"
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {}
              {selected?.contactId != null && (
                <div className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Tags (panel-side)
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {getTags(selected.contactId).length === 0 && (
                      <span className="text-xs text-muted-foreground">No tags</span>
                    )}
                    {getTags(selected.contactId).map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-[10px] gap-1 pr-1">
                        {tag}
                        <button
                          onClick={() => removeTag(selected.contactId!, tag)}
                          className="ml-0.5 hover:text-destructive"
                          aria-label={`Remove ${tag}`}
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <Input
                      placeholder="Add tag..."
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && tagInput.trim()) {
                          e.preventDefault();
                          addTag(selected.contactId!, tagInput);
                          setTagInput('');
                        }
                      }}
                      className="h-7 text-xs flex-1"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs px-2"
                      disabled={!tagInput.trim()}
                      onClick={() => {
                        if (tagInput.trim()) {
                          addTag(selected.contactId!, tagInput);
                          setTagInput('');
                        }
                      }}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              )}
            </DialogBody>
          )}
          <DialogFooter className="justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setSelected(null);
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Close
            </Button>
            <div className="flex gap-2">
              {selected && (
                <Button variant="outline" size="sm" onClick={() => openEditDialog(selected)} disabled={!online}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
              )}
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setModal('delete');
                }}
                disabled={!online}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'edit'}
        onOpenChange={(o) => {
          if (!o) {
            setModal('none');
            setEditContactId(null);
          }
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Pencil className="h-4 w-4 text-primary" /> Edit Contact
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <Input
              placeholder="Name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="h-9"
              autoFocus
            />
            <Input
              placeholder="Phone number"
              value={editNumber}
              onChange={(e) => setEditNumber(e.target.value)}
              className="h-9 font-mono"
            />
            <Input
              placeholder="Email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="h-9"
            />
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setModal('none');
                setEditContactId(null);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={editContact} disabled={editContactId == null}>
              <Pencil className="h-3.5 w-3.5" /> Save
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
            <DialogTitle className="text-base flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" /> Clear All on Device?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will permanently delete{' '}
              <span className="font-medium text-foreground">{contacts.length} contacts</span> from the device. This
              cannot be undone.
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
              <Trash2 className="h-4 w-4 text-destructive" /> Delete {selectedIds.size} contacts?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              This will permanently delete{' '}
              <span className="font-medium text-foreground">
                {selectedIds.size} contact{selectedIds.size === 1 ? '' : 's'}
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

      {}
      <input ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={handleFileSelect} className="hidden" />
    </div>
  );
}

interface ContactRowProps {
  contact: ContactEntry;
  online: boolean;
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: number) => void;

  virtualized?: boolean;
  onClick: () => void;
  onDial: (number: string) => void;
  onSendSMS: (number: string) => void;
  onCopyText: (text: string, label?: string) => void;
  onEdit: (c: ContactEntry) => void;
  onDelete: (c: ContactEntry) => void;
}

export const ContactRow = memo(function ContactRow({
  contact,
  online,
  bulkMode = false,
  selected = false,
  onToggleSelect,
  virtualized = false,
  onClick,
  onDial,
  onSendSMS,
  onCopyText,
  onEdit,
  onDelete,
}: ContactRowProps) {
  const numbers = getAllNumbers(contact);
  const emails = getAllEmails(contact);
  const hasMultipleNumbers = numbers.length > 1;
  const hasMultipleEmails = emails.length > 1;
  const handleRowClick =
    bulkMode && contact.contactId != null && onToggleSelect ? () => onToggleSelect(contact.contactId!) : onClick;
  return (
    <Card
      variant="interactive"
      className={cn(
        'p-3',
        selected && 'border-primary/50 bg-primary/5',
        virtualized && 'content-visibility-auto contain-intrinsic-size-auto-80px',
      )}
      style={
        virtualized ? ({ contentVisibility: 'auto', containIntrinsicSize: '80px' } as React.CSSProperties) : undefined
      }
      onClick={handleRowClick}
    >
      <div className="flex items-start gap-3">
        {bulkMode && (
          <Checkbox
            checked={selected}
            onCheckedChange={() => contact.contactId != null && onToggleSelect?.(contact.contactId)}
            disabled={contact.contactId == null}
            className="shrink-0 mt-1"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        )}
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-medium text-sm',
            avatarColor(contact.name),
          )}
        >
          {getInitials(contact.name)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-medium truncate">{contact.name || 'Unknown'}</span>
            {contact.type != null && (
              <Badge variant={typeBadgeVariant(contact.type)} className="text-[9px] shrink-0">
                {typeLabel(contact.type)}
              </Badge>
            )}
            {hasMultipleNumbers && (
              <Badge variant="secondary" className="text-[9px] shrink-0" data-tooltip={`${numbers.length} numbers`}>
                {numbers.length}#
              </Badge>
            )}
            {hasMultipleEmails && (
              <Badge variant="secondary" className="text-[9px] shrink-0" data-tooltip={`${emails.length} emails`}>
                {emails.length}@
              </Badge>
            )}
          </div>
          <div className="font-mono text-xs text-muted-foreground mt-0.5 truncate">{contact.number || '-'}</div>
          {contact.email && <div className="text-[11px] text-muted-foreground/70 truncate">{contact.email}</div>}
        </div>
        {!bulkMode && (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              align="end"
              trigger={
                <Button variant="ghost" size="icon-sm" disabled={!online} data-tooltip="Actions">
                  <MoreVertical className="h-3.5 w-3.5" />
                </Button>
              }
            >
              <DropdownMenuItem icon={Phone} onClick={() => onDial(contact.number)}>
                Dial
              </DropdownMenuItem>
              <DropdownMenuItem icon={MessageSquare} onClick={() => onSendSMS(contact.number)}>
                Send SMS
              </DropdownMenuItem>
              <DropdownMenuItem icon={Copy} onClick={() => onCopyText(contact.number, 'Number copied')}>
                Copy Number
              </DropdownMenuItem>
              {contact.email && (
                <DropdownMenuItem icon={Mail} onClick={() => onCopyText(contact.email!, 'Email copied')}>
                  Copy Email
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem icon={Pencil} onClick={() => onEdit(contact)}>
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem destructive icon={Trash2} onClick={() => onDelete(contact)}>
                Delete
              </DropdownMenuItem>
            </DropdownMenu>
          </div>
        )}
      </div>
    </Card>
  );
});
