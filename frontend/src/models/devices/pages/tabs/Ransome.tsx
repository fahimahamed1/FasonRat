import { useState, useCallback, useMemo, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import type { DeviceOutletContext } from '@/shared/types';
import { useAuthStore } from '@/store/auth';
import { DevicePageHeader, ErrorAlert, SectionCard } from '@/models/devices/components/shared';
import { Card, CardContent } from '@/components/ui/card';
import { cn, timeAgo } from '@/shared/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { toast } from '@/components/ui/toast-store';
import {
  ShieldAlert,
  Lock,
  Unlock,
  RefreshCw,
  Trash2,
  AlertTriangle,
  Eye,
  EyeOff,
  ShieldCheck,
  Key,
  Bell,
  Eraser,
  ChevronDown,
  ChevronRight,
  Clock,
} from 'lucide-react';

interface RansomeStatus {
  state: string;
  locked?: boolean;
  manifestId?: string | null;
  startedAt?: number | null;
  finishedAt?: number | null;
  note?: string | null;
  hasKey?: boolean;
  disableCameraApplied?: boolean;
  capabilities?: Record<string, boolean> | null;
  overlayShown?: boolean;
  error?: string | null;
}

interface RansomeEvent {
  at: number;
  action: string;
  manifestId?: string | null;
  ok: boolean;
  detail?: string | null;
}

interface RansomeNote {
  text: string;
  updatedAt: number;
}

interface RansomeState {
  status: RansomeStatus | null;
  note: RansomeNote | null;
  events: RansomeEvent[];
}

interface RansomePayload {
  action: string;
  manifestId?: string;
  startedAt?: number;
  finishedAt?: number;
  note?: string;
  hasKey?: boolean;
  disableCameraApplied?: boolean;
  overlayShown?: boolean;
  text?: string;
  state?: string;
  locked?: boolean;
  capabilities?: Record<string, boolean> | null;
  error?: string;
  message?: string;
  ok?: boolean;
  reason?: string;
  attempts?: number;
}

const toastedRansomeEvents = new Set<string>();

function dedupedToast(key: string, fn: () => void): void {
  if (toastedRansomeEvents.has(key)) return;
  toastedRansomeEvents.add(key);
  fn();
  setTimeout(() => toastedRansomeEvents.delete(key), 5000);
}

function stableKey(prefix: string, ...parts: Array<string | number | null | undefined>): string {
  const tail = parts.map((p) => (p == null || p === '' ? 'unknown' : String(p))).join('-');
  return `${prefix}-${tail}`;
}

const INITIAL_STATE: RansomeState = { status: null, note: null, events: [] };

function reduceRansome(state: RansomeState, payload: RansomePayload): RansomeState {
  const action = payload.action;
  if (!action) return state;
  const status = state.status ?? { state: 'unknown' };

  switch (action) {
    case 'lock_start':
      return {
        ...state,
        status: {
          ...status,
          state: 'locking',
          manifestId: payload.manifestId ?? status.manifestId,
          startedAt: payload.startedAt ?? status.startedAt,
          note: payload.note ?? status.note ?? null,
          hasKey: payload.hasKey ?? status.hasKey,
          disableCameraApplied: payload.disableCameraApplied ?? status.disableCameraApplied,
          error: undefined,
        },
      };
    case 'locked':
      return {
        ...state,
        status: {
          ...status,
          state: 'locked',
          locked: true,
          manifestId: payload.manifestId ?? status.manifestId,
          startedAt: payload.startedAt ?? status.startedAt,
          finishedAt: payload.finishedAt ?? Date.now(),
          note: payload.note ?? status.note ?? null,
          disableCameraApplied: payload.disableCameraApplied ?? status.disableCameraApplied,
          hasKey: payload.hasKey ?? status.hasKey,
          capabilities: payload.capabilities ?? status.capabilities ?? null,
          overlayShown: payload.overlayShown ?? status.overlayShown,
          error: undefined,
        },
      };
    case 'unlock_start':
      return {
        ...state,
        status: { ...status, state: 'unlocking', manifestId: payload.manifestId ?? status.manifestId, error: undefined },
      };
    case 'unlocked':
      return {
        ...state,
        status: {
          state: 'unlocked',
          locked: false,
          manifestId: payload.manifestId ?? null,
          startedAt: null,
          finishedAt: payload.finishedAt ?? Date.now(),
          hasKey: false,
          disableCameraApplied: false,
          capabilities: null,
          overlayShown: false,
          error: undefined,
        },
      };
    case 'unlock_partial':
      return {
        ...state,
        status: {
          ...status,
          state: 'locked',
          locked: true,
          finishedAt: payload.finishedAt ?? Date.now(),
          error: payload.message ?? 'Unlock partial failure',
        },
      };
    case 'force_cleared':
      return {
        ...state,
        status: {
          state: 'unlocked',
          locked: false,
          manifestId: payload.manifestId ?? null,
          finishedAt: payload.finishedAt ?? Date.now(),
          hasKey: false,
          disableCameraApplied: false,
          error: undefined,
        },
      };
    case 'wipe_device':
      if (payload.ok) {
        dedupedToast(stableKey('wipe', payload.manifestId), () =>
          toast.success('Device wipe initiated', 'Factory reset in progress'),
        );
      } else {
        dedupedToast(stableKey('wipe-fail', payload.reason), () =>
          toast.error('Wipe failed', payload.reason ?? 'unknown'),
        );
      }
      return state;
    case 'no_overlay':
      dedupedToast(stableKey('no-overlay', payload.manifestId), () =>
        toast.error('Overlay permission missing', 'Ransom note not shown on device'),
      );
      return {
        ...state,
        status: { ...status, overlayShown: false, error: 'Overlay permission missing' },
      };
    case 'rejected':
      dedupedToast(stableKey('reject', payload.action, payload.reason), () =>
        toast.warning(`Ransome ${payload.action ?? ''} rejected`, payload.reason ?? 'unknown'),
      );
      return state;
    case 'note':
      return { ...state, note: { text: payload.text ?? '', updatedAt: Date.now() } };
    case 'unlock_attempt':
      if (payload.ok) {
        dedupedToast(stableKey('unlock-ok', payload.attempts), () =>
          toast.success('Inline unlock succeeded', 'Device unlocking'),
        );
      } else {
        dedupedToast(stableKey('unlock-fail', payload.attempts), () =>
          toast.warning('Inline unlock failed', `${payload.reason ?? 'wrong key'} (attempt ${payload.attempts ?? '?'})`),
        );
      }
      return state;
    case 'refresh_overlay':
      return state;
    case 'status':
      return {
        ...state,
        status: {
          state: payload.state ?? status.state,
          locked: payload.locked ?? false,
          manifestId: payload.manifestId ?? status.manifestId ?? null,
          startedAt: payload.startedAt ?? status.startedAt ?? null,
          finishedAt: payload.finishedAt ?? status.finishedAt ?? null,
          note: payload.note ?? status.note ?? null,
          hasKey: payload.hasKey ?? status.hasKey,
          disableCameraApplied: payload.disableCameraApplied ?? status.disableCameraApplied,
          capabilities: payload.capabilities ?? status.capabilities ?? null,
          overlayShown: payload.overlayShown ?? status.overlayShown,
          error: status.error ?? null,
        },
      };
    case 'error':
      dedupedToast(stableKey('err', payload.message ?? payload.error), () =>
        toast.error('Ransome error', payload.message ?? payload.error ?? 'unknown'),
      );
      return {
        ...state,
        status: { ...status, state: 'failed', error: payload.message ?? payload.error ?? null },
      };
    default:
      return state;
  }
}

const CAP_ITEMS: Array<{ key: string; label: string }> = [
  { key: 'deviceAdmin', label: 'Device Admin' },
  { key: 'deviceOwner', label: 'Device Owner' },
  { key: 'overlay', label: 'Overlay' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'batteryExempt', label: 'Battery' },
  { key: 'storage', label: 'Storage' },
  { key: 'lockTaskCapable', label: 'LockTask' },
  { key: 'screenCaptureDisabled', label: 'Screenshot Block' },
];

const MIN_KEY_LEN = 8;

export default function RansomePage() {
  const { clientId: id, online } = useOutletContext<DeviceOutletContext>();
  const { isAdmin } = useAuthStore();
  const admin = isAdmin();

  const { data, loading, error, refresh, send, commandStatus, commandSummary, lastAction } = useDeviceData<
    RansomeState,
    RansomePayload
  >({
    clientId: id,
    page: 'ransome',
    eventName: 'client:ransome',
    extractSnapshot: (raw) => {
      const r = raw as { status?: RansomeState['status']; note?: RansomeState['note']; events?: RansomeEvent[] };
      return {
        status: r.status ?? null,
        note: r.note ?? null,
        events: r.events ?? [],
      };
    },
    initialValue: INITIAL_STATE,
    reducer: reduceRansome,
    skipRefreshOnActions: new Set(['status', 'refreshOverlay']),
  });

  const [lockKey, setLockKey] = useState('');
  const [lockKeyConfirm, setLockKeyConfirm] = useState('');
  const [note, setNote] = useState('');

  const [unlockKey, setUnlockKey] = useState('');

  const [showKeys, setShowKeys] = useState({ lock: false, unlock: false });

  const [forceClearOpen, setForceClearOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirmToken, setWipeConfirmToken] = useState('');
  const [eventsOpen, setEventsOpen] = useState(false);

  const status = data.status;
  const isLocked = status?.state === 'locked' || status?.locked === true;
  const isLocking = status?.state === 'locking';
  const isUnlocking = status?.state === 'unlocking';
  const caps = status?.capabilities ?? null;

  useEffect(() => {
    setNote(data.note?.text ?? data.status?.note ?? '');
  }, [data.note, data.status?.note]);

  useEffect(() => {
    if (commandStatus === 'error' && lastAction) {
      toast.error(`${lastAction} failed${commandSummary ? `: ${commandSummary}` : ''}`);
    }
  }, [commandStatus, lastAction, commandSummary]);

  const handleLock = useCallback(async () => {
    if (!lockKey) {
      toast.error('Unlock key is required');
      return;
    }
    if (lockKey !== lockKeyConfirm) {
      toast.error('Keys do not match');
      return;
    }
    if (lockKey.length < MIN_KEY_LEN) {
      toast.error(`Key must be at least ${MIN_KEY_LEN} characters`);
      return;
    }
    try {
      await send('ransome', 'lock', { password: lockKey, keyConfirm: lockKeyConfirm, note });
    } catch {
      toast.error('Failed to send lock command');
    }
  }, [lockKey, lockKeyConfirm, note, send]);

  const handleUnlock = useCallback(async () => {
    if (!unlockKey) {
      toast.error('Unlock key is required');
      return;
    }
    try {
      await send('ransome', 'unlock', { password: unlockKey });
      setUnlockKey('');
    } catch {
      toast.error('Failed to send unlock command');
    }
  }, [unlockKey, send]);

  const handleForceClear = useCallback(async () => {
    setForceClearOpen(false);
    try {
      await send('ransome', 'forceClear', {});
    } catch {
      toast.error('Failed to send force-clear command');
    }
  }, [send]);

  const handleWipe = useCallback(async () => {
    if (wipeConfirmToken !== 'WIPE') {
      toast.error('Type WIPE in the confirm field to proceed');
      return;
    }
    setWipeOpen(false);
    setWipeConfirmToken('');
    try {
      await send('ransome', 'wipeDevice', {});
    } catch {
      toast.error('Failed to send wipe command');
    }
  }, [wipeConfirmToken, send]);

  const handleNoteUpdate = useCallback(async () => {
    try {
      await send('ransome', 'note', { text: note });
    } catch {
      toast.error('Failed to update note');
    }
  }, [note, send]);

  const handleRefreshOverlay = useCallback(async () => {
    try {
      await send('ransome', 'refreshOverlay', {});
    } catch {
      toast.error('Failed to refresh overlay');
    }
  }, [send]);

  const lockValid = !!lockKey && lockKey === lockKeyConfirm && lockKey.length >= MIN_KEY_LEN;

  const lastEvents = useMemo(() => (data.events ?? []).slice(-8).reverse(), [data.events]);

  const isUnknown = !status || status.state === 'unknown' || status.state === 'failed';
  const lockStateLabel = isLocked
    ? 'Locked'
    : isLocking
      ? 'Locking'
      : isUnlocking
        ? 'Unlocking'
        : isUnknown
          ? 'Unknown'
          : 'Unlocked';
  const lockStateVariant = (
    isLocked ? 'destructive' : isLocking || isUnlocking || isUnknown ? 'warning' : 'success'
  ) as 'destructive' | 'warning' | 'success';

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Ransome"
        subtitle="Lock the device screen"
        refresh={refresh}
        loading={loading}
        badge={{ label: lockStateLabel, variant: lockStateVariant, dot: true }}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
        actions={[
          {
            label: 'Refresh Overlay',
            icon: RefreshCw,
            onClick: handleRefreshOverlay,
            disabled: !isLocked || !online,
            variant: 'outline',
          },
        ]}
      />

      {!online && <ErrorAlert message="Device is offline. Reconnect to send lock commands." />}
      {error && <ErrorAlert message={error} onRetry={refresh} />}

      <Card
        className={cn(
          'border transition-colors',
          isLocked ? 'border-destructive/30' : isLocking || isUnlocking ? 'border-warning/30' : 'border-success/30',
        )}
      >
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg',
                isLocked ? 'bg-destructive/10' : isLocking || isUnlocking ? 'bg-warning/10' : 'bg-success/10',
              )}
            >
              {isLocked ? (
                <Lock className="h-5 w-5 text-destructive" />
              ) : isLocking || isUnlocking ? (
                <RefreshCw className="h-5 w-5 animate-spin text-warning" />
              ) : (
                <Unlock className="h-5 w-5 text-success" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{lockStateLabel}</p>
              <p className="text-xs text-muted-foreground">
                {isLocked
                  ? 'Device is locked down'
                  : isLocking
                    ? 'Lock command sent, waiting…'
                    : isUnlocking
                      ? 'Unlock command sent, waiting…'
                      : 'Device is unlocked'}
                {status?.startedAt ? ` · Started ${timeAgo(status.startedAt)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {status?.overlayShown && (
              <Badge variant="success" dot>
                Overlay
              </Badge>
            )}
            {status?.hasKey && (
              <Badge variant="outline" dot>
                Key set
              </Badge>
            )}
            {status?.disableCameraApplied && (
              <Badge variant="destructive" dot>
                Camera off
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 stagger">
        <SectionCard title="Status Details" icon={ShieldAlert}>
          <div className="space-y-2">
            <StatusRow
              icon={isLocked ? Lock : Unlock}
              label="Lock state"
              value={isLocked ? 'Locked' : 'Unlocked'}
              variant={isLocked ? 'destructive' : 'success'}
            />
            <StatusRow
              icon={Eye}
              label="Overlay"
              value={status?.overlayShown ? 'Shown' : 'Hidden'}
              variant={status?.overlayShown ? 'success' : 'outline'}
            />
            <StatusRow
              icon={Key}
              label="Unlock key"
              value={status?.hasKey ? 'Set' : 'Not set'}
              variant={status?.hasKey ? 'success' : 'outline'}
            />
            <StatusRow
              icon={ShieldCheck}
              label="Camera"
              value={status?.disableCameraApplied ? 'Disabled' : 'Active'}
              variant={status?.disableCameraApplied ? 'destructive' : 'success'}
            />
            {status?.startedAt && <StatusRow icon={Clock} label="Started" value={timeAgo(status.startedAt)} />}
            {status?.finishedAt && <StatusRow icon={Clock} label="Finished" value={timeAgo(status.finishedAt)} />}
            {status?.manifestId && (
              <StatusRow icon={Key} label="Lock ID" value={status.manifestId.slice(0, 8) + '…'} mono />
            )}
          </div>

          {caps && (
            <div className="mt-3 border-t border-hairline pt-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Device capabilities
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CAP_ITEMS.map((c) => (
                  <Badge
                    key={c.label}
                    variant={caps[c.key] ? 'success' : 'destructive'}
                    dot
                    className="text-[10px]"
                    data-tooltip={caps[c.key] ? 'Available' : 'Missing'}
                  >
                    {c.label}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {status?.error && (
            <div className="mt-3 flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive animate-in-fast">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="break-words">{status.error}</span>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Lock Device" icon={Lock}>
          <div className="space-y-3">
            <KeyInput
              id="lock-key"
              label="Unlock key"
              value={lockKey}
              onChange={setLockKey}
              placeholder="Key"
              show={showKeys.lock}
              onToggleShow={() => setShowKeys((s) => ({ ...s, lock: !s.lock }))}
              disabled={!online || isLocking}
            />
            <KeyInput
              id="lock-key2"
              label="Confirm key"
              value={lockKeyConfirm}
              onChange={setLockKeyConfirm}
              placeholder="Confirm key"
              show={showKeys.lock}
              onToggleShow={() => setShowKeys((s) => ({ ...s, lock: !s.lock }))}
              disabled={!online || isLocking}
            />
            <div className="space-y-1.5">
              <Label htmlFor="note">Ransome notes</Label>
              <Textarea
                id="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Notes"
                rows={2}
                disabled={!online || isLocking}
              />
              {isLocked && (
                <Button
                  onClick={handleNoteUpdate}
                  disabled={!online}
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                >
                  Update Note
                </Button>
              )}
            </div>
            <Button
              onClick={handleLock}
              disabled={!online || isLocking || !lockValid}
              variant="destructive"
              className="w-full"
              loading={isLocking}
            >
              {!isLocking && <Lock className="h-3.5 w-3.5" />}
              {isLocking ? 'Locking…' : 'Lock Device'}
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Unlock Device" icon={Unlock}>
          <div className="space-y-3">
            <KeyInput
              id="unlock-key"
              label="Unlock key"
              value={unlockKey}
              onChange={setUnlockKey}
              placeholder="Key"
              show={showKeys.unlock}
              onToggleShow={() => setShowKeys((s) => ({ ...s, unlock: !s.unlock }))}
              disabled={!online || isUnlocking}
              autoComplete="off"
            />
            <Button
              onClick={handleUnlock}
              disabled={!online || isUnlocking || !unlockKey}
              variant="default"
              className="w-full"
              loading={isUnlocking}
            >
              {!isUnlocking && <Unlock className="h-3.5 w-3.5" />}
              {isUnlocking ? 'Unlocking…' : 'Unlock Device'}
            </Button>

            {admin && (
              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-destructive">Admin only</p>
                <Button
                  onClick={() => setForceClearOpen(true)}
                  disabled={!online}
                  variant="outline"
                  className="w-full text-destructive hover:bg-destructive/10"
                  size="sm"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Force Clear
                </Button>
                <Button
                  onClick={() => setWipeOpen(true)}
                  disabled={!online}
                  variant="outline"
                  className="w-full text-destructive hover:bg-destructive/10"
                  size="sm"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Wipe Device
                </Button>
                <div className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning/10 p-2 text-[10px] text-warning">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Force Clear</strong> removes the overlay without a key. <strong>Wipe</strong> factory-resets
                    the device.
                  </span>
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard
          title="Recent Events"
          icon={Bell}
          actions={
            lastEvents.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEventsOpen((o) => !o)}
                className="h-7 px-2 text-xs"
              >
                {eventsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                {lastEvents.length} {lastEvents.length === 1 ? 'event' : 'events'}
              </Button>
            ) : undefined
          }
        >
          {lastEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">No ransome events recorded yet.</p>
          ) : eventsOpen ? (
            <div className="max-h-[300px] space-y-1.5 overflow-y-auto">
              {lastEvents.map((e, idx) => (
                <div
                  key={`${e.at}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-1.5 transition-colors hover:bg-accent/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={e.ok ? 'success' : 'destructive'} dot className="text-[10px]">
                        {e.action}
                      </Badge>
                      {e.manifestId && (
                        <span className="truncate font-mono text-[10px] text-muted-foreground" title={e.manifestId}>
                          {e.manifestId.slice(0, 8)}…
                        </span>
                      )}
                    </div>
                    {e.detail && <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{e.detail}</p>}
                  </div>
                  <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{timeAgo(e.at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {lastEvents.length} {lastEvents.length === 1 ? 'event' : 'events'} recorded. Click to expand.
            </p>
          )}
        </SectionCard>
      </div>

      <ConfirmDialog
        open={forceClearOpen}
        title="Force-clear manifest?"
        description="Clears the overlay and manifest without the unlock key. Only for lost keys."
        confirmLabel="Force Clear"
        variant="destructive"
        onConfirm={handleForceClear}
        onCancel={() => setForceClearOpen(false)}
      />

      <ConfirmDialog
        open={wipeOpen}
        title="Wipe device?"
        description="Factory reset and full storage wipe. Needs Device Admin. Type WIPE to confirm."
        confirmLabel="Wipe Now"
        variant="destructive"
        onConfirm={handleWipe}
        onCancel={() => {
          setWipeOpen(false);
          setWipeConfirmToken('');
        }}
      >
        <Input
          value={wipeConfirmToken}
          onChange={(e) => setWipeConfirmToken(e.target.value)}
          placeholder='Type "WIPE" to confirm'
          className="mt-2"
          autoComplete="off"
        />
      </ConfirmDialog>
    </div>
  );
}

function KeyInput({
  id,
  label,
  hint,
  value,
  onChange,
  placeholder,
  show,
  onToggleShow,
  disabled,
  autoComplete,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  show: boolean;
  onToggleShow: () => void;
  disabled?: boolean;
  autoComplete?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {hint && <span className="text-muted-foreground/60"> ({hint})</span>}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete={autoComplete ?? 'new-password'}
          className="pr-10"
        />
        <button
          type="button"
          onClick={onToggleShow}
          className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          aria-label={show ? 'Hide key' : 'Show key'}
        >
          {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}

function StatusRow({
  icon: Icon,
  label,
  value,
  variant,
  mono,
}: {
  icon: typeof Lock;
  label: string;
  value: string;
  variant?: 'success' | 'destructive' | 'outline';
  mono?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-accent/40">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        {label}
      </span>
      {variant ? (
        <Badge variant={variant} dot className="text-[10px]">
          {value}
        </Badge>
      ) : (
        <span className={cn('text-xs font-medium tabular-nums', mono && 'font-mono')}>{value}</span>
      )}
    </div>
  );
}
