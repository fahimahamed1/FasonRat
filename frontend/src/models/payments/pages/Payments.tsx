import { useCallback, useEffect, useRef, useState } from 'react';
import { paymentsApi, type AdminPaymentRequestView, type PaymentsListData } from '@/models/payments/api';
import { fetchAuthObjectURL } from '@/lib/api-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SearchInput } from '@/components/ui/search-input';
import { SkeletonTable } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from '@/components/ui/toast-store';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Receipt,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Ban,
  Eye,
  Copy,
  User,
  Clock,
  ShieldCheck,
  ImageIcon,
  MessageSquare,
} from 'lucide-react';
import { copyToClipboard, getErrorMessage, formatDate, cn } from '@/shared/utils';

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

function RequestStatusBadge({ status }: { status: AdminPaymentRequestView['status'] }) {
  if (status === 'approved') return <Badge variant="success" dot>Approved</Badge>;
  if (status === 'rejected') return <Badge variant="destructive" dot>Rejected</Badge>;
  return <Badge variant="warning" dot>Pending</Badge>;
}

export default function PaymentsPage() {
  const [requests, setRequests] = useState<AdminPaymentRequestView[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [search, setSearch] = useState('');

  const [detail, setDetail] = useState<AdminPaymentRequestView | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotLoading, setScreenshotLoading] = useState(false);
  const [actionMode, setActionMode] = useState<'approve' | 'reject' | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const copiedTxidRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedTxid, setCopiedTxid] = useState<number | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const params: { status?: 'pending' | 'approved' | 'rejected'; search?: string } = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const res = await paymentsApi.listRequests(params);
      if (res.data?.success) {
        const data = res.data.data as PaymentsListData;
        setRequests(data.requests ?? []);
        setCounts(data.counts ?? { pending: 0, approved: 0, rejected: 0 });
        setDisabled(false);
        setError(null);
      } else {
        setError(res.data.error || 'Failed to load payment requests');
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        setDisabled(true);
        setError(null);
      } else {
        setError(getErrorMessage(err, 'Failed to load payment requests'));
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    return () => {
      if (copiedTxidRef.current) clearTimeout(copiedTxidRef.current);
    };
  }, []);

  const openDetail = async (request: AdminPaymentRequestView) => {
    setDetail(request);
    setScreenshotUrl(null);
    setActionMode(null);
    setAdminNote('');
    setRejectReason('');
    setActionError(null);
    if (request.hasScreenshot) {
      setScreenshotLoading(true);
      const url = await fetchAuthObjectURL(paymentsApi.screenshotUrl(request.id));
      setScreenshotUrl(url);
      setScreenshotLoading(false);
    }
  };

  const closeDetail = () => {
    setDetail(null);
    setActionMode(null);
    if (screenshotUrl) {
      URL.revokeObjectURL(screenshotUrl);
      setScreenshotUrl(null);
    }
  };

  const handleCopyTxid = async (request: AdminPaymentRequestView) => {
    const ok = await copyToClipboard(request.txid);
    if (ok) {
      setCopiedTxid(request.id);
      if (copiedTxidRef.current) clearTimeout(copiedTxidRef.current);
      copiedTxidRef.current = setTimeout(() => setCopiedTxid(null), 2000);
    }
  };

  const handleAction = async () => {
    if (!detail || !actionMode) return;
    if (actionMode === 'reject' && !rejectReason.trim()) {
      setActionError('A reason is required when rejecting a payment');
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const res =
        actionMode === 'approve'
          ? await paymentsApi.approve(detail.id, adminNote.trim() || undefined)
          : await paymentsApi.reject(detail.id, rejectReason.trim());
      if (res.data?.success) {
        if (actionMode === 'approve') {
          toast.success('Payment approved.');
        } else {
          toast.success('Payment rejected.');
        }
        closeDetail();
        await fetchRequests();
      } else {
        setActionError(res.data.error || 'Action failed');
      }
    } catch (err: unknown) {
      setActionError(getErrorMessage(err, 'Action failed'));
    } finally {
      setActionBusy(false);
    }
  };

  if (disabled) {
    return (
      <div className="space-y-6 animate-in">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <Receipt className="relative h-4.5 w-4.5 text-primary" aria-hidden="true" />
            </div>
            Payments
          </h1>
        </div>
        <EmptyState
          icon={Receipt}
          title="Payments are disabled"
          description="Enable subscriptions in Settings."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <Receipt className="relative h-4.5 w-4.5 text-primary" aria-hidden="true" />
            </div>
            Payments
          </h1>
          <p className="text-sm text-muted-foreground">Pending payment requests.</p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchRequests} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs>
          <TabsList>
            <TabsTrigger
              role="tab"
              active={statusFilter === 'pending'}
              onClick={() => setStatusFilter('pending')}
              className="px-3 py-1.5 text-xs"
            >
              Pending {counts.pending > 0 && <span className="ml-1 font-semibold text-warning">{counts.pending}</span>}
            </TabsTrigger>
            <TabsTrigger
              role="tab"
              active={statusFilter === 'approved'}
              onClick={() => setStatusFilter('approved')}
              className="px-3 py-1.5 text-xs"
            >
              Approved {counts.approved}
            </TabsTrigger>
            <TabsTrigger
              role="tab"
              active={statusFilter === 'rejected'}
              onClick={() => setStatusFilter('rejected')}
              className="px-3 py-1.5 text-xs"
            >
              Rejected {counts.rejected}
            </TabsTrigger>
            <TabsTrigger
              role="tab"
              active={statusFilter === 'all'}
              onClick={() => setStatusFilter('all')}
              className="px-3 py-1.5 text-xs"
            >
              All
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="ml-auto w-full sm:w-64">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user or TXID…"
            aria-label="Search payment requests"
          />
        </div>
      </div>

      {error && (
        <div
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
          role="alert"
          aria-live="assertive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {statusFilter === 'all' ? 'All' : statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1)} Requests
          </CardTitle>
          <CardDescription>
            {requests.length} request{requests.length === 1 ? '' : 's'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <SkeletonTable />
          ) : requests.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No payment requests"
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>TXID</TableHead>
                    <TableHead>Screenshot</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reviewer</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((r) => (
                    <TableRow key={r.id} className={r.status === 'pending' ? 'bg-warning/[0.03]' : undefined}>
                      <TableCell>
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          <User className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                          {r.username || `User ${r.userId.slice(0, 8)}`}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums text-xs">{formatDate(r.createdAt)}</TableCell>
                      <TableCell className="text-xs">
                        {r.methodName} · {r.currency} {r.network}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">{r.amount}</TableCell>
                      <TableCell className="max-w-[130px] truncate font-mono text-xs" title={r.txid}>
                        {r.txid}
                      </TableCell>
                      <TableCell>
                        {r.hasScreenshot ? (
                          <Badge variant="secondary">
                            <ImageIcon className="h-3 w-3" aria-hidden="true" /> Yes
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <RequestStatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.reviewedByName ? (
                          <span className="flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" /> {r.reviewedByName}
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button variant="outline" size="sm" onClick={() => openDetail(r)}>
                            <Eye className="h-3.5 w-3.5" /> Review
                          </Button>
                          {r.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => {
                                  openDetail(r);
                                  setActionMode('approve');
                                }}
                                className="bg-success/90 hover:bg-success text-white"
                              >
                                <CheckCircle className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => {
                                  openDetail(r);
                                  setActionMode('reject');
                                }}
                              >
                                <Ban className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(o) => (o ? undefined : closeDetail())} size="lg">
        <DialogContent>
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  Payment Request #{detail.id} <RequestStatusBadge status={detail.status} />
                </DialogTitle>
                <DialogDescription>
                  Submitted {formatDate(detail.createdAt)} by {detail.username || `user ${detail.userId.slice(0, 8)}`}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 rounded-md border border-hairline bg-inset/30 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Method</p>
                    <p className="mt-0.5 text-sm font-medium">
                      {detail.methodName} · {detail.currency} ({detail.network})
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Amount</p>
                    <p className="mt-0.5 text-sm font-medium tabular-nums">{detail.amount}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Plan duration</p>
                    <p className="mt-0.5 text-sm font-medium">{detail.periodDays} days</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Transaction ID</p>
                    <div className="mt-0.5 flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 font-mono text-xs">
                        {detail.txid}
                      </code>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => handleCopyTxid(detail)}
                        aria-label="Copy transaction ID"
                        data-tooltip={copiedTxid === detail.id ? 'Copied!' : 'Copy TXID'}
                      >
                        {copiedTxid === detail.id ? (
                          <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Reviewed by</p>
                    <p className="mt-0.5 flex items-center gap-1 text-sm font-medium">
                      {detail.reviewedByName ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {detail.reviewedByName}
                          {detail.reviewedAt && (
                            <span className="text-xs text-muted-foreground">({formatDate(detail.reviewedAt)})</span>
                          )}
                        </>
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>

                {detail.rejectReason && (
                  <div
                    className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                    role="alert"
                  >
                    <Ban className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-medium">Rejection reason</p>
                      <p className="mt-0.5 text-xs">{detail.rejectReason}</p>
                    </div>
                  </div>
                )}

                {detail.adminNote && (
                  <div className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm">
                    <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <p className="font-medium">Internal admin note</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{detail.adminNote}</p>
                    </div>
                  </div>
                )}

                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> Payment screenshot
                  </p>
                  {screenshotLoading ? (
                    <p className="text-xs text-muted-foreground">Loading screenshot…</p>
                  ) : screenshotUrl ? (
                    <a href={screenshotUrl} target="_blank" rel="noreferrer" className="block">
                      <img
                        src={screenshotUrl}
                        alt={`Payment screenshot for request #${detail.id}`}
                        className="max-h-64 w-auto rounded-md border border-hairline object-contain"
                      />
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground">No screenshot.</p>
                  )}
                </div>

                  {detail.status === 'pending' && !actionMode && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/20 bg-warning/5 p-3">
                    <Clock className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                      Pending · {detail.periodDays} days
                    </p>
                    <Button
                      size="sm"
                      onClick={() => setActionMode('approve')}
                      className="bg-success/90 hover:bg-success text-white"
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => setActionMode('reject')}>
                      <Ban className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                )}

                {detail.status === 'pending' && actionMode && (
                  <div className="space-y-3 rounded-md border border-hairline p-4">
                    {actionError && (
                      <div
                        className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                        role="alert"
                        aria-live="assertive"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {actionError}
                      </div>
                    )}
                    {actionMode === 'approve' ? (
                      <>
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" /> Approve this payment
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="approve-note">Note (optional)</Label>
                          <Input
                            id="approve-note"
                            type="text"
                            value={adminNote}
                            onChange={(e) => setAdminNote(e.target.value)}
                            placeholder="Note"
                            maxLength={2000}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Ban className="h-4 w-4 text-destructive" aria-hidden="true" /> Reject this payment
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="reject-reason">Reason</Label>
                          <Input
                            id="reject-reason"
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Reason"
                            maxLength={1000}
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter>
                {detail.status === 'pending' && actionMode ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setActionMode(null)} disabled={actionBusy}>
                      Back
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleAction}
                      loading={actionBusy}
                      disabled={actionBusy}
                      className={cn(actionMode === 'approve' ? 'bg-success/90 hover:bg-success text-white' : undefined)}
                      variant={actionMode === 'reject' ? 'destructive' : 'default'}
                    >
                      {actionMode === 'approve' ? (
                        <>
                          <CheckCircle className="h-3.5 w-3.5" /> Approve
                        </>
                      ) : (
                        <>
                          <Ban className="h-3.5 w-3.5" /> Reject
                        </>
                      )}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" size="sm" onClick={closeDetail}>
                    Close
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
