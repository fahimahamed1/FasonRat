import { useState, useCallback, useRef, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceCommand } from '@/models/devices/hooks';
import { onTypedEvent, getAdminSocket } from '@/lib/socket-client';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast-store';
import {
  Lock,
  Unlock,
  Loader2,
  Smartphone,
  RefreshCw,
  X,
  ShieldAlert,
  Fingerprint,
  KeyRound,
  Info,
  Hand,
  Eraser,
  AlertTriangle,
  Clock,
  Wifi,
} from 'lucide-react';
import { DevicePageHeader, LoadingSkeleton, SectionCard } from '@/models/devices/components/shared';
import { Card, CardContent } from '@/components/ui/card';
import type { DeviceOutletContext } from '@/shared/types';
import { cn, timeAgo } from '@/shared/utils';
import type { Socket } from 'socket.io-client';
import { useRefreshShortcut } from '@/hooks/useRefreshShortcut';

type UnlockMode = 'swipe' | 'pin' | 'pattern';

interface UnlockPayload {
  action: string;
  outcome?: string;
  message?: string;
  locked?: boolean;
  connected?: boolean;
  lockScreenType?: string;
  screenOn?: boolean;
}

const MIN_CODE_LEN = 4;
const UNLOCK_TIMEOUT_MS = 30_000;
const LOCK_TIMEOUT_MS = 15_000;

const MODE_TABS: { value: UnlockMode; label: string; icon: typeof Hand; hint: string }[] = [
  { value: 'swipe', label: 'Swipe', icon: Hand, hint: 'Swipe up only, for devices with no lock security' },
  { value: 'pin', label: 'PIN', icon: KeyRound, hint: 'Enter numeric PIN (digits 0-9)' },
  { value: 'pattern', label: 'Pattern', icon: Hand, hint: 'Draw pattern on the 3×3 grid' },
];

export default function UnlockPage() {
  const { clientId: id, online } = useOutletContext<DeviceOutletContext>();

  const [mode, setMode] = useState<UnlockMode>('swipe');
  const [pin, setPin] = useState('');
  const [pattern, setPattern] = useState('');
  const [locked, setLocked] = useState<boolean | null>(null);
  const [screenOn, setScreenOn] = useState<boolean | null>(null);
  const [a11yConnected, setA11yConnected] = useState<boolean | null>(null);
  const [lockScreenType, setLockScreenType] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(!!getAdminSocket()?.connected);
  const [busy, setBusy] = useState<'unlock' | 'lock' | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const busyRef = useRef<'unlock' | 'lock' | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const { send, commandStatus, commandSummary } = useDeviceCommand(id);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (commandStatus !== 'idle' || !id) setLoading(false);
  }, [id, commandStatus]);

  useEffect(() => {
    const s: Socket | null = getAdminSocket();
    const update = () => setSocketConnected(!!getAdminSocket()?.connected);
    update();
    const poll = setInterval(update, 2000);
    const onConn = () => setSocketConnected(true);
    const onDisc = () => setSocketConnected(false);
    if (s) {
      s.on('connect', onConn);
      s.on('disconnect', onDisc);
    }
    return () => {
      clearInterval(poll);
      if (s) {
        s.off('connect', onConn);
        s.off('disconnect', onDisc);
      }
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    send('unlock', 'status').catch(() => {});
  }, [id, send]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== id) return;
        send('unlock', 'status').catch(() => {});
      },
      id,
    );
    return unsub;
  }, [id, send]);

  useEffect(() => {
    if (!id || !online) return;
    const interval = setInterval(() => {
      if (!document.hidden) send('unlock', 'status').catch(() => {});
    }, 10_000);
    return () => clearInterval(interval);
  }, [id, online, send]);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:unlock',
      (cid: string, payload: UnlockPayload) => {
        if (cid !== id) return;
        const action = String(payload.action ?? '');

        if (action === 'status') {
          if (typeof payload.locked === 'boolean') setLocked(payload.locked);
          if (typeof payload.connected === 'boolean') setA11yConnected(payload.connected);
          if (typeof payload.lockScreenType === 'string') setLockScreenType(payload.lockScreenType);
          if (typeof payload.screenOn === 'boolean') setScreenOn(payload.screenOn);
          setLastUpdated(Date.now());
          return;
        }

        if (action === 'start' || action === 'lock' || action === 'cancel') {
          if (typeof payload.locked === 'boolean') setLocked(payload.locked);
          setLastUpdated(Date.now());
          return;
        }

        if (action !== 'result') return;

        if (busyRef.current) {
          setBusy(null);
          busyRef.current = null;
          if (unlockTimerRef.current) {
            clearTimeout(unlockTimerRef.current);
            unlockTimerRef.current = null;
          }
          if (lockTimerRef.current) {
            clearTimeout(lockTimerRef.current);
            lockTimerRef.current = null;
          }
        }

        setLocked(payload.locked === true);
        setLastUpdated(Date.now());

        const outcome = String(payload.outcome ?? '');
        const message = String(payload.message ?? '');
        if (outcome === 'unlocked') toast.success(message || 'Device unlocked');
        else if (outcome === 'locked') toast.success(message || 'Device locked');
        else if (outcome === 'cancelled') toast.info(message || 'Operation cancelled');
        else toast.error(message || 'Operation failed');
      },
      id,
    );
    return unsub;
  }, [id]);

  useEffect(() => {
    const unsub = onTypedEvent('client:disconnect', (cid: string) => {
      if (cid !== id) return;
      if (busyRef.current) {
        setBusy(null);
        busyRef.current = null;
        if (unlockTimerRef.current) {
          clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = null;
        }
        if (lockTimerRef.current) {
          clearTimeout(lockTimerRef.current);
          lockTimerRef.current = null;
        }
        toast.error('Device disconnected', 'Unlock operation aborted');
      }
    });
    return unsub;
  }, [id]);

  useRefreshShortcut(() => {
    send('unlock', 'status').catch(() => {});
  });

  useAutoFetch({
    hasData: locked !== null,
    commandStatus,
    fetchFn: async () => {
      if (online) await send('unlock', 'status').catch(() => {});
    },
  });

  const getUnlockCode = useCallback((): string | undefined => {
    if (mode === 'pin') return pin || undefined;
    if (mode === 'pattern') return pattern || undefined;
    return undefined;
  }, [mode, pin, pattern]);

  const doUnlock = useCallback(async () => {
    if (!id) return;
    setConfirmOpen(false);
    setBusy('unlock');
    busyRef.current = 'unlock';
    unlockTimerRef.current = setTimeout(() => {
      if (busyRef.current === 'unlock') {
        setBusy(null);
        busyRef.current = null;
        unlockTimerRef.current = null;
        toast.error('Unlock timed out', 'Device may be offline or Accessibility is off.');
        send('unlock', 'cancel').catch(() => {});
      }
    }, UNLOCK_TIMEOUT_MS);
    try {
      await send('unlock', 'start', { pin: getUnlockCode() });
    } catch (err: unknown) {
      if (unlockTimerRef.current) {
        clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = null;
      }
      setBusy(null);
      busyRef.current = null;
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(apiErr || 'Failed to send unlock command');
    }
  }, [id, send, getUnlockCode]);

  const requestUnlock = useCallback(() => {
    if (mode === 'swipe') doUnlock();
    else setConfirmOpen(true);
  }, [mode, doUnlock]);

  const doLock = useCallback(async () => {
    if (!id) return;
    setBusy('lock');
    busyRef.current = 'lock';
    lockTimerRef.current = setTimeout(() => {
      if (busyRef.current === 'lock') {
        setBusy(null);
        busyRef.current = null;
        lockTimerRef.current = null;
        toast.error('Lock timed out', 'Device may be offline.');
        send('unlock', 'cancel').catch(() => {});
      }
    }, LOCK_TIMEOUT_MS);
    try {
      await send('unlock', 'lock');
    } catch (err: unknown) {
      if (lockTimerRef.current) {
        clearTimeout(lockTimerRef.current);
        lockTimerRef.current = null;
      }
      setBusy(null);
      busyRef.current = null;
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(apiErr || 'Failed to send lock command');
    }
  }, [id, send]);

  const doCancel = useCallback(async () => {
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    if (lockTimerRef.current) {
      clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
    setBusy(null);
    busyRef.current = null;
    try {
      await send('unlock', 'cancel');
    } catch {}
    toast.info('Operation cancelled');
  }, [send]);

  const refreshStatus = useCallback(async () => {
    try {
      await send('unlock', 'status');
    } catch (err: unknown) {
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(apiErr || 'Failed to refresh status');
    }
  }, [send]);

  const canAct = online && socketConnected && busy === null;
  if (loading) return <LoadingSkeleton rows={3} />;

  const isLocked = locked === true;
  const isUnlocked = locked === false;
  const isBusy = busy !== null;
  const needsA11y = a11yConnected === false && online;
  const screenOff = screenOn === false && online;
  const canUnlock =
    mode === 'swipe' || (mode === 'pin' && pin.length >= MIN_CODE_LEN) || (mode === 'pattern' && pattern.length >= MIN_CODE_LEN);
  const secureLockType =
    lockScreenType && !['unknown', 'none', 'swipe'].includes(lockScreenType) ? lockScreenType.toUpperCase() : null;

  const subtitleParts: string[] = [];
  if (!online) subtitleParts.push('Offline');
  else if (!socketConnected) subtitleParts.push('Socket Disconnected');
  if (isLocked) subtitleParts.push('Locked');
  else if (isUnlocked) subtitleParts.push('Unlocked');
  if (needsA11y) subtitleParts.push('No Accessibility');
  if (screenOff) subtitleParts.push('Screen Off');
  if (secureLockType) subtitleParts.push(`${secureLockType} lock`);
  if (lastUpdated) subtitleParts.push(`Updated ${timeAgo(lastUpdated)}`);
  const subtitle = subtitleParts.join(' · ');

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Remote Lock & Unlock"
        subtitle={subtitle}
        badge={
          isLocked
            ? { label: 'Locked', variant: 'destructive', dot: true }
            : isUnlocked
              ? { label: 'Unlocked', variant: 'success', dot: true }
              : undefined
        }
        actions={[{ label: 'Refresh', icon: RefreshCw, onClick: refreshStatus, disabled: !canAct, variant: 'outline' as const }]}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {needsA11y && (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-start gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning/10">
              <ShieldAlert className="h-5 w-5 text-warning" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-warning">Accessibility Service Required</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Needs the Accessibility Service to drive the screen. Turn it on in device Settings, under Accessibility.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {screenOff && (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-start gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning/10">
              <Smartphone className="h-5 w-5 text-warning" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-warning">Screen is Off</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Unlock will try to wake the screen but may fail on some devices. Try anyway, or ask the user to tap it.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card
        className={cn(
          'border animate-in',
          isLocked ? 'border-destructive/30' : isUnlocked ? 'border-success/30' : 'border-hairline',
        )}
      >
        <CardContent className="py-10 text-center">
          <div className="relative mb-4 inline-block">
            <div
              className={cn(
                'absolute inset-0 rounded-full blur-xl',
                isLocked ? 'bg-destructive/10' : isUnlocked ? 'bg-success/10' : 'bg-muted',
              )}
            />
            <div
              className={cn(
                'relative flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline',
                isLocked ? 'bg-destructive/10' : isUnlocked ? 'bg-success/10' : 'bg-card',
              )}
            >
              {isBusy ? (
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              ) : isLocked ? (
                <Lock className="h-8 w-8 text-destructive" />
              ) : isUnlocked ? (
                <Unlock className="h-8 w-8 text-success" />
              ) : (
                <Smartphone className="h-8 w-8 text-muted-foreground" />
              )}
            </div>
          </div>
          <h4 className="mb-1 text-lg font-semibold">
            {isBusy
              ? busy === 'unlock'
                ? 'Unlocking…'
                : 'Locking…'
              : isLocked
                ? 'Locked'
                : isUnlocked
                  ? 'Unlocked'
                  : 'Unknown'}
          </h4>
          <p className="mx-auto mb-4 max-w-xs text-xs text-muted-foreground">
            {isBusy
              ? 'Working…'
              : isLocked
                ? secureLockType ? `${secureLockType} lock` : 'Screen is locked'
                : isUnlocked
                  ? 'Screen is open'
                  : 'Tap Refresh to query device'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isLocked ? (
              <Badge variant="destructive" dot>Locked</Badge>
            ) : isUnlocked ? (
              <Badge variant="success" dot>Unlocked</Badge>
            ) : (
              <Badge variant="idle" dot>Unknown</Badge>
            )}
            {lastUpdated && (
              <Badge variant="outline">
                <Clock className="h-3 w-3" /> Updated {timeAgo(lastUpdated)}
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 stagger sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center gap-3 p-3.5">
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors',
                a11yConnected === false ? 'bg-warning/10' : 'bg-primary/10',
              )}
            >
              <Fingerprint className={cn('h-5 w-5', a11yConnected === false ? 'text-warning' : 'text-primary')} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {a11yConnected === false ? 'No Accessibility' : 'A11y Connected'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {a11yConnected === false ? 'Required for unlock' : 'Service ready'}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-3.5">
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                online ? 'bg-success/10' : 'bg-muted',
              )}
            >
              <Wifi className={cn('h-5 w-5', online ? 'text-success' : 'text-muted-foreground')} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {online ? (socketConnected ? 'Online' : 'Socket Down') : 'Offline'}
              </p>
              <p className="text-[11px] text-muted-foreground">{lastUpdated ? timeAgo(lastUpdated) : 'Not checked'}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <SectionCard title="Unlock" icon={Unlock}>
        <Tabs defaultValue={mode} key={mode}>
          <TabsList variant="pill">
            {MODE_TABS.map((tab) => (
              <TabsTrigger
                key={tab.value}
                variant="pill"
                active={mode === tab.value}
                onClick={() => !isBusy && setMode(tab.value)}
                disabled={isBusy}
              >
                <tab.icon className="h-3 w-3" /> {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent>
            {mode === 'swipe' && (
              <div className="flex flex-col items-center py-6 text-center">
                <div className="relative mb-3 inline-block">
                  <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl" />
                  <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-card">
                    <Hand className="h-8 w-8 text-primary" />
                  </div>
                </div>
                <p className="text-sm font-medium">Swipe</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Wakes the screen and swipes up.
                </p>
              </div>
            )}

            {mode === 'pin' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <Input
                    type="password"
                    placeholder="PIN"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
                    disabled={isBusy}
                    maxLength={16}
                    className="h-10 text-center font-mono text-sm tracking-widest"
                  />
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Info className="h-3 w-3 shrink-0" />
                  Enter the device PIN
                </p>
              </div>
            )}

            {mode === 'pattern' && (
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Info className="h-3 w-3 shrink-0" />
                  Draw the lock pattern
                </p>
                <div className="flex justify-center py-2">
                  <PatternDrawer value={pattern} onChange={setPattern} disabled={isBusy} />
                </div>
                {pattern.length > 0 && !isBusy && (
                  <div className="flex justify-center">
                    <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setPattern('')}>
                      <Eraser className="h-3 w-3" /> Clear Pattern
                    </Button>
                  </div>
                )}
              </div>
            )}

            <Button
              onClick={requestUnlock}
              disabled={!canAct || !canUnlock}
              className="h-11 w-full gap-2 text-sm font-medium"
            >
              {busy === 'unlock' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Unlock className="h-5 w-5" />}
              {busy === 'unlock' ? 'Unlocking…' : 'Unlock Device'}
            </Button>
          </TabsContent>
        </Tabs>
      </SectionCard>

      <SectionCard title="Lock" icon={Lock}>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Locks the device screen using Accessibility's{' '}
            <code className="rounded bg-inset px-1 font-mono text-[10px]">GLOBAL_ACTION_LOCK_SCREEN</code>.
          </p>
          <Button
            onClick={doLock}
            variant="outline"
            disabled={!canAct}
            className="h-11 w-full gap-2 text-sm font-medium"
          >
            {busy === 'lock' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-5 w-5" />}
            {busy === 'lock' ? 'Locking…' : 'Lock Device'}
          </Button>
        </div>
      </SectionCard>

      {isBusy && (
        <Button onClick={doCancel} variant="ghost" size="sm" className="h-9 w-full gap-2 text-xs">
          <X className="h-4 w-4" /> Cancel Operation
        </Button>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Confirm Unlock
            </DialogTitle>
            <DialogDescription>
              This will send the {mode === 'pin' ? 'PIN' : 'pattern'} to the device. A wrong code can lock the user out
              longer, up to factory reset. Check the code first.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-1.5 rounded-md bg-inset px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Mode</span>
                <Badge variant="outline">{mode === 'pin' ? 'PIN' : 'Pattern'}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Length</span>
                <span className="font-mono font-medium tabular-nums">
                  {(mode === 'pin' ? pin : pattern).length} {mode === 'pin' ? 'digits' : 'dots'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Code</span>
                <span className="font-mono text-xs tracking-widest">
                  {mode === 'pin' ? '•'.repeat(pin.length) : pattern}
                </span>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)} disabled={isBusy}>
              Cancel
            </Button>
            <Button size="sm" onClick={doUnlock} disabled={isBusy} className="gap-2">
              {busy === 'unlock' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
              Yes, Unlock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const PATTERN_SIZE = 260;
const PATTERN_PADDING = 36;
const PATTERN_DOT_RADIUS = 14;
const PATTERN_HIT_RADIUS = 32;

function getDotCenter(n: number): { x: number; y: number } {
  const row = Math.floor((n - 1) / 3);
  const col = (n - 1) % 3;
  const gap = (PATTERN_SIZE - PATTERN_PADDING * 2) / 2;
  return {
    x: PATTERN_PADDING + col * gap,
    y: PATTERN_PADDING + row * gap,
  };
}

function PatternDrawer({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drawingRef = useRef(false);
  const dotsRef = useRef<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [activeDots, setActiveDots] = useState<number[]>([]);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (drawingRef.current) return;
    const parsed = value
      .split('')
      .map(Number)
      .filter((n) => n >= 1 && n <= 9);
    dotsRef.current = parsed;
    setActiveDots(parsed);
  }, [value]);

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '9') {
        const n = parseInt(e.key, 10);
        if (!dotsRef.current.includes(n)) {
          dotsRef.current = [...dotsRef.current, n];
          setActiveDots(dotsRef.current);
          onChange(dotsRef.current.join(''));
        }
      } else if (e.key === 'Backspace') {
        if (dotsRef.current.length > 0) {
          dotsRef.current = dotsRef.current.slice(0, -1);
          setActiveDots(dotsRef.current);
          onChange(dotsRef.current.join(''));
        }
      } else if (e.key === 'Escape') {
        dotsRef.current = [];
        setActiveDots([]);
        onChange('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, onChange]);

  const getPos = (e: React.MouseEvent | React.TouchEvent): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    let clientX: number, clientY: number;
    if ('touches' in e) {
      if (e.touches.length === 0) return null;
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    return {
      x: ((clientX - rect.left) / rect.width) * PATTERN_SIZE,
      y: ((clientY - rect.top) / rect.height) * PATTERN_SIZE,
    };
  };

  const addDot = (n: number) => {
    if (dotsRef.current.includes(n)) return false;
    dotsRef.current = [...dotsRef.current, n];
    setActiveDots(dotsRef.current);
    onChange(dotsRef.current.join(''));
    return true;
  };

  const checkHit = (pos: { x: number; y: number }): number | null => {
    for (let n = 1; n <= 9; n++) {
      if (dotsRef.current.includes(n)) continue;
      const c = getDotCenter(n);
      if (Math.hypot(pos.x - c.x, pos.y - c.y) <= PATTERN_HIT_RADIUS) return n;
    }
    return null;
  };

  const handleStart = (e: React.MouseEvent | React.TouchEvent) => {
    if (disabled) return;
    e.preventDefault();
    const pos = getPos(e);
    if (!pos) return;
    drawingRef.current = true;
    setDrawing(true);
    dotsRef.current = [];
    setActiveDots([]);
    setCursorPos(pos);
    const hit = checkHit(pos);
    if (hit !== null) addDot(hit);
    else onChange('');
  };

  const handleMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const pos = getPos(e);
    if (!pos) return;
    setCursorPos(pos);
    const hit = checkHit(pos);
    if (hit !== null) addDot(hit);
  };

  const handleEnd = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setDrawing(false);
    setCursorPos(null);
  };

  const pathPoints = activeDots.map((n) => {
    const p = getDotCenter(n);
    return `${p.x},${p.y}`;
  });

  return (
    <svg
      ref={svgRef}
      width={PATTERN_SIZE}
      height={PATTERN_SIZE}
      viewBox={`0 0 ${PATTERN_SIZE} ${PATTERN_SIZE}`}
      className={cn(
        'touch-none select-none rounded-2xl border-2 bg-card/30',
        disabled && 'pointer-events-none opacity-50',
        drawing ? 'border-primary/40' : 'border-hairline',
      )}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
      onTouchCancel={handleEnd}
      style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
    >
      {pathPoints.length >= 2 && (
        <polyline
          points={pathPoints.join(' ')}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {drawing && activeDots.length > 0 && cursorPos && (
        <line
          x1={getDotCenter(activeDots[activeDots.length - 1]).x}
          y1={getDotCenter(activeDots[activeDots.length - 1]).y}
          x2={cursorPos.x}
          y2={cursorPos.y}
          stroke="var(--color-primary)"
          strokeWidth={3}
          strokeLinecap="round"
          opacity={0.5}
          strokeDasharray="2 6"
        />
      )}
      {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => {
        const p = getDotCenter(n);
        const isActive = activeDots.includes(n);
        const orderIdx = activeDots.indexOf(n);
        return (
          <g key={n}>
            {isActive && (
              <circle
                cx={p.x}
                cy={p.y}
                r={PATTERN_DOT_RADIUS + 6}
                fill="color-mix(in oklch, var(--color-primary) 18%, transparent)"
              />
            )}
            <circle
              cx={p.x}
              cy={p.y}
              r={PATTERN_DOT_RADIUS}
              fill={isActive ? 'var(--color-primary)' : 'transparent'}
              stroke={
                isActive
                  ? 'var(--color-primary)'
                  : 'color-mix(in oklch, var(--color-muted-foreground) 35%, transparent)'
              }
              strokeWidth={2}
            />
            {isActive && (
              <text
                x={p.x}
                y={p.y + 4}
                textAnchor="middle"
                fill="var(--color-primary-foreground)"
                fontSize={12}
                fontWeight={700}
              >
                {orderIdx + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
