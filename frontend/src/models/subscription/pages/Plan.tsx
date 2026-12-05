import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { subscriptionApi } from '@/models/subscription/api';
import type { PaymentRequestView, PlanPaymentMethod, SubscriptionPlan } from '@/models/subscription/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { SkeletonCards } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast-store';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CreditCard,
  Copy,
  CheckCircle,
  AlertCircle,
  Clock,
  Wallet,
  RefreshCw,
  Upload,
  Hourglass,
  Ban,
  FileText,
  Send,
} from 'lucide-react';
import { copyToClipboard, getErrorMessage, formatDate, cn } from '@/shared/utils';

const PLAN_POLL_MS = 30_000;

const STATUS_BADGES: Record<
  SubscriptionPlan['status'],
  { variant: 'success' | 'warning' | 'destructive' | 'offline' | 'secondary'; dot: boolean }
> = {
  trial: { variant: 'warning', dot: true },
  active: { variant: 'success', dot: true },
  pending: { variant: 'secondary', dot: true },
  rejected: { variant: 'destructive', dot: true },
  expired: { variant: 'offline', dot: true },
  none: { variant: 'offline', dot: false },
};

function remainingLabel(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return null;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rem = minutes % 60;
    return rem > 0 ? `${hours}h ${rem}m left` : `${hours}h left`;
  }
  const days = Math.floor(hours / 24);
  return `${days} days left`;
}

function RequestStatusBadge({ status }: { status: PaymentRequestView['status'] }) {
  if (status === 'approved') return <Badge variant="success" dot>Approved</Badge>;
  if (status === 'rejected') return <Badge variant="destructive" dot>Rejected</Badge>;
  return <Badge variant="warning" dot>Pending</Badge>;
}

export default function PlanPage() {
  const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [methodId, setMethodId] = useState<string>('');
  const [txid, setTxid] = useState('');
  const [amount, setAmount] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedWallet, setCopiedWallet] = useState<string | null>(null);

  const fetchPlan = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await subscriptionApi.getPlan();
      if (res.data?.success) {
        setPlan(res.data.data as SubscriptionPlan);
        setDisabled(false);
        setError(null);
      } else {
        setError(res.data.error || 'Failed to load plan');
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        setDisabled(true);
        setError(null);
      } else {
        setError(getErrorMessage(err, 'Failed to load plan'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlan();
  }, [fetchPlan]);

  useEffect(() => {
    if (disabled) return;
    const timer = setInterval(() => fetchPlan(true), PLAN_POLL_MS);
    return () => clearInterval(timer);
  }, [disabled, fetchPlan]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const openSubscribe = () => {
    const defaultMethod = plan?.paymentMethods[0];
    setMethodId(defaultMethod ? String(defaultMethod.id) : '');
    setTxid('');
    setAmount(plan ? (plan.price.cents / 100).toFixed(2) : '');
    setScreenshot(null);
    setFormError(null);
    setSubscribeOpen(true);
  };

  const selectedMethod: PlanPaymentMethod | undefined = useMemo(
    () => plan?.paymentMethods.find((m) => String(m.id) === methodId),
    [plan, methodId],
  );

  const handleCopyWallet = async (method: PlanPaymentMethod) => {
    const ok = await copyToClipboard(method.walletAddress);
    if (ok) {
      setCopiedWallet(String(method.id));
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedWallet(null), 2000);
    }
  };

  const handleSubmit = async () => {
    if (!selectedMethod) {
      setFormError('Select a payment method');
      return;
    }
    if (txid.trim().length < 8) {
      setFormError('Enter the transaction ID (min 8 characters)');
      return;
    }
    if (!/^\d{1,9}(\.\d{1,8})?$/.test(amount.trim())) {
      setFormError('Enter the amount');
      return;
    }
    if (screenshot && screenshot.size > 5 * 1024 * 1024) {
      setFormError('Screenshot must be smaller than 5 MB');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await subscriptionApi.subscribe(
        { methodId: selectedMethod.id, txid: txid.trim(), amount: amount.trim() },
        screenshot,
      );
      if (res.data?.success) {
        setSubscribeOpen(false);
        toast.success('Payment submitted.');
        await fetchPlan(true);
      } else {
        setFormError(res.data.error || 'Failed to submit payment');
      }
    } catch (err: unknown) {
      setFormError(getErrorMessage(err, 'Failed to submit payment'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-in">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Plan</h1>
        </div>
        <SkeletonCards count={3} />
      </div>
    );
  }

  if (disabled) {
    return (
      <div className="space-y-6 animate-in">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <CreditCard className="relative h-4.5 w-4.5 text-primary" aria-hidden="true" />
            </div>
            Plan
          </h1>
        </div>
        <EmptyState
          icon={CreditCard}
          title="Subscriptions are disabled"
          description="Check back later."
        />
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div className="space-y-6 animate-in">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Plan</h1>
        </div>
        <EmptyState
          icon={AlertCircle}
          title="Could not load your plan"
          description={error || 'Please refresh and try again.'}
          action={{ label: 'Retry', onClick: () => fetchPlan() }}
        />
      </div>
    );
  }

  const statusBadge = STATUS_BADGES[plan.status] ?? STATUS_BADGES.none;
  const canSubscribe = !plan.pendingRequest && plan.paymentMethods.length > 0;
  const trialRemaining = plan.status === 'trial' ? remainingLabel(plan.trial.expiresAt) : null;

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <CreditCard className="relative h-4.5 w-4.5 text-primary" aria-hidden="true" />
            </div>
            Plan
          </h1>
          <p className="text-sm text-muted-foreground">Your subscription.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => fetchPlan()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" /> Current Plan
            </CardTitle>
            <CardDescription>
              {plan.price.display} every {plan.price.periodDays} days, paid in crypto.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-md border border-hairline bg-inset/30 p-3">
              <span className="text-sm text-muted-foreground">Status</span>
              <Badge variant={statusBadge.variant} dot={statusBadge.dot}>
                {plan.statusLabel}
              </Badge>
            </div>
            {plan.periodEnd && (
              <div className="flex items-center justify-between rounded-md border border-hairline p-3">
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" /> Subscription expires
                </span>
                <span className="tabular-nums text-sm font-medium">{formatDate(plan.periodEnd)}</span>
              </div>
            )}
            {plan.daysRemaining != null && (
              <div className="flex items-center justify-between rounded-md border border-hairline p-3">
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Hourglass className="h-3.5 w-3.5" /> Time remaining
                </span>
                <span className="text-sm font-medium">
                  {plan.daysRemaining} day{plan.daysRemaining === 1 ? '' : 's'}
                </span>
              </div>
            )}
            {plan.status === 'trial' && (
              <div className="rounded-md border border-warning/20 bg-warning/10 p-3">
                <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
                  <Clock className="h-3.5 w-3.5" /> Free trial active
                </p>
                <p className="mt-1 text-xs text-warning/90">
                  {trialRemaining ?? 'Expiring soon'} · ends{' '}
                  {plan.trial.expiresAt ? formatDate(plan.trial.expiresAt) : '—'}
                </p>
              </div>
            )}
            <div className="flex items-center justify-between rounded-md border border-hairline p-3">
              <span className="text-sm text-muted-foreground">Monthly price</span>
              <span className="text-sm font-semibold tabular-nums">{plan.price.display} USD</span>
            </div>
            <Button className="w-full" onClick={openSubscribe} disabled={!canSubscribe}>
              <Send className="h-4 w-4" />
              {plan.status === 'active' ? 'Extend Subscription' : 'Subscribe / Upgrade'}
            </Button>
            {plan.paymentMethods.length === 0 && (
              <p className="text-xs text-muted-foreground">No payment methods configured.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" /> Wallets
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {plan.instructions && (
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Payment instructions
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{plan.instructions}</p>
              </div>
            )}
            {plan.paymentMethods.map((m) => (
              <div key={m.id} className="rounded-md border border-hairline p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{m.name}</span>
                  <Badge variant="secondary">{m.currency}</Badge>
                  <Badge variant="outline">{m.network}</Badge>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 font-mono text-xs">
                    {m.walletAddress}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => handleCopyWallet(m)}
                    aria-label={`Copy ${m.name} wallet address`}
                    data-tooltip={copiedWallet === String(m.id) ? 'Copied!' : 'Copy address'}
                  >
                    {copiedWallet === String(m.id) ? (
                      <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {plan.pendingRequest && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Hourglass className="h-4 w-4 text-warning" /> Pending
            </CardTitle>
            <CardDescription>Submitted {formatDate(plan.pendingRequest.createdAt)}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 rounded-md border border-warning/20 bg-warning/5 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Method</p>
                <p className="mt-0.5 text-sm font-medium">
                  {plan.pendingRequest.methodName} · {plan.pendingRequest.currency} ({plan.pendingRequest.network})
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Amount</p>
                <p className="mt-0.5 text-sm font-medium tabular-nums">{plan.pendingRequest.amount}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Transaction ID</p>
                <p className="mt-0.5 truncate font-mono text-xs" title={plan.pendingRequest.txid}>
                  {plan.pendingRequest.txid}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Screenshot</p>
                <p className="mt-0.5 text-sm font-medium">
                  {plan.pendingRequest.hasScreenshot ? 'Attached' : 'Not provided'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" /> Your Payment History
          </CardTitle>
          <CardDescription>Last {plan.recentRequests.length} submissions.</CardDescription>
        </CardHeader>
        <CardContent>
          {plan.recentRequests.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No payments yet"
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>TXID</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plan.recentRequests.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap tabular-nums text-xs">{formatDate(r.createdAt)}</TableCell>
                      <TableCell className="text-xs">
                        {r.methodName} · {r.currency} {r.network}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">{r.amount}</TableCell>
                      <TableCell className="max-w-[140px] truncate font-mono text-xs" title={r.txid}>
                        {r.txid}
                      </TableCell>
                      <TableCell>
                        <RequestStatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="max-w-[220px] text-xs text-muted-foreground">
                        {r.status === 'rejected' && r.rejectReason ? (
                          <span className="flex items-center gap-1 text-destructive">
                            <Ban className="h-3 w-3 shrink-0" aria-hidden="true" /> {r.rejectReason}
                          </span>
                        ) : r.status === 'approved' && r.reviewedByName ? (
                          <span>Approved by {r.reviewedByName}</span>
                        ) : (
                          <span>Awaiting review</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={subscribeOpen} onOpenChange={setSubscribeOpen} size="lg">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" /> Submit Payment
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {formError && (
              <div
                className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                role="alert"
                aria-live="assertive"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {formError}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="subscribe-method">Payment method</Label>
              <Select
                id="subscribe-method"
                value={methodId}
                onChange={(e) => setMethodId(e.target.value)}
                options={plan.paymentMethods.map((m) => ({
                  value: String(m.id),
                  label: `${m.name} — ${m.currency} (${m.network})`,
                }))}
                placeholder={plan.paymentMethods.length > 0 ? 'Choose a method' : 'No methods available'}
                disabled={plan.paymentMethods.length === 0}
              />
              {selectedMethod && (
                <p className="text-xs text-muted-foreground">
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    {selectedMethod.walletAddress.slice(0, 20)}…{selectedMethod.walletAddress.slice(-6)}
                  </code>{' '}
                  · {selectedMethod.network}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="subscribe-txid">Transaction ID (TXID)</Label>
                <Input
                  id="subscribe-txid"
                  type="text"
                  value={txid}
                  onChange={(e) => setTxid(e.target.value)}
                  placeholder="TXID"
                  className="font-mono text-sm"
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="subscribe-amount">Amount sent</Label>
                <Input
                  id="subscribe-amount"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={plan.price.display}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="subscribe-screenshot">Payment screenshot (optional)</Label>
              <label
                htmlFor="subscribe-screenshot"
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-hairline p-3 text-sm transition-colors hover:border-primary/40 hover:bg-accent/40',
                )}
              >
                <Upload className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {screenshot ? screenshot.name : 'PNG, JPEG or WebP · max 5 MB'}
                </span>
                {screenshot && <Badge variant="secondary">{(screenshot.size / 1024).toFixed(0)} KB</Badge>}
                <input
                  id="subscribe-screenshot"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSubscribeOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} loading={submitting} disabled={submitting}>
              <Send className="h-3.5 w-3.5" /> Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
