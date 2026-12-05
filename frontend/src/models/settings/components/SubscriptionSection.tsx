import { useCallback, useEffect, useState } from 'react';
import { subscriptionApi } from '@/models/subscription/api';
import type { PaymentMethodItem, SubscriptionSettingsView } from '@/models/subscription/types';
import { useAuthStore } from '@/store/auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { useConfirm } from '@/components/ConfirmDialog';
import {
  CreditCard,
  Save,
  AlertCircle,
  CheckCircle,
  Plus,
  Pencil,
  Trash2,
  Wallet,
} from 'lucide-react';
import { getErrorMessage } from '@/shared/utils';

interface MethodFormState {
  name: string;
  currency: string;
  network: string;
  walletAddress: string;
  enabled: boolean;
  sortOrder: string;
}

const EMPTY_METHOD_FORM: MethodFormState = {
  name: '',
  currency: 'USDT',
  network: 'BEP20',
  walletAddress: '',
  enabled: true,
  sortOrder: '0',
};

export function SubscriptionSection() {
  const { checkAuth } = useAuthStore();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const [settings, setSettings] = useState<SubscriptionSettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(true);
  const [priceInput, setPriceInput] = useState('2.00');
  const [periodDays, setPeriodDays] = useState('30');
  const [trialEnabled, setTrialEnabled] = useState(true);
  const [trialDays, setTrialDays] = useState('1');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [methodDialog, setMethodDialog] = useState<{ mode: 'create' | 'edit'; method?: PaymentMethodItem } | null>(null);
  const [methodForm, setMethodForm] = useState<MethodFormState>(EMPTY_METHOD_FORM);
  const [methodSaving, setMethodSaving] = useState(false);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [methodBusyId, setMethodBusyId] = useState<number | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await subscriptionApi.getSettings();
      if (res.data?.success) {
        const data = res.data.data as SubscriptionSettingsView;
        setSettings(data);
        setEnabled(data.enabled);
        setPriceInput((data.monthlyPriceCents / 100).toFixed(2));
        setPeriodDays(String(data.periodDays));
        setTrialEnabled(data.trialEnabled);
        setTrialDays(String(data.trialDays));
        setInstructions(data.paymentInstructions);
        setError(null);
      } else {
        setError(res.data.error || 'Failed to load subscription settings');
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load subscription settings'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const refreshNav = async () => {
    await checkAuth();
  };

  const handleSave = async () => {
    const priceCents = Math.round(parseFloat(priceInput) * 100);
    if (isNaN(priceCents) || priceCents < 50) {
      setSaveError('Monthly price must be at least $0.50');
      return;
    }
    const days = parseInt(periodDays, 10);
    if (isNaN(days) || days < 1 || days > 3650) {
      setSaveError('Period must be 1–3650 days');
      return;
    }
    const tDays = parseInt(trialDays, 10);
    if (trialEnabled && (isNaN(tDays) || tDays < 0 || tDays > 90)) {
      setSaveError('Trial length must be 0–90 days');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await subscriptionApi.updateSettings({
        enabled,
        monthlyPriceCents: priceCents,
        periodDays: days,
        trialEnabled,
        trialDays: trialEnabled ? Math.max(0, tDays) : 0,
        paymentInstructions: instructions,
      });
      if (res.data?.success) {
        toast.success('Settings saved.');
        await refreshNav();
        await loadSettings();
      } else {
        setSaveError(res.data.error || 'Failed to save settings');
      }
    } catch (err: unknown) {
      setSaveError(getErrorMessage(err, 'Failed to save settings'));
    } finally {
      setSaving(false);
    }
  };

  const openCreateMethod = () => {
    setMethodForm(EMPTY_METHOD_FORM);
    setMethodError(null);
    setMethodDialog({ mode: 'create' });
  };

  const openEditMethod = (method: PaymentMethodItem) => {
    setMethodForm({
      name: method.name,
      currency: method.currency,
      network: method.network,
      walletAddress: method.walletAddress,
      enabled: method.enabled,
      sortOrder: String(method.sortOrder),
    });
    setMethodError(null);
    setMethodDialog({ mode: 'edit', method });
  };

  const handleSaveMethod = async () => {
    const form = methodForm;
    if (!form.name.trim()) {
      setMethodError('Name is required');
      return;
    }
    if (!form.currency.trim()) {
      setMethodError('Currency is required');
      return;
    }
    if (!form.network.trim()) {
      setMethodError('Network is required');
      return;
    }
    if (form.walletAddress.trim().length < 10) {
      setMethodError('Wallet address looks too short');
      return;
    }
    const sort = parseInt(form.sortOrder, 10);
    if (isNaN(sort) || sort < 0 || sort > 999) {
      setMethodError('Sort order must be 0–999');
      return;
    }
    setMethodSaving(true);
    setMethodError(null);
    try {
      const body = {
        name: form.name.trim(),
        currency: form.currency.trim(),
        network: form.network.trim(),
        walletAddress: form.walletAddress.trim(),
        enabled: form.enabled,
        sortOrder: sort,
      };
      const res =
        methodDialog?.mode === 'create'
          ? await subscriptionApi.createPaymentMethod(body)
          : await subscriptionApi.updatePaymentMethod(methodDialog!.method!.id, body);
      if (res.data?.success) {
        toast.success(methodDialog?.mode === 'create' ? 'Method added.' : 'Method saved.');
        setMethodDialog(null);
        await loadSettings();
      } else {
        setMethodError(res.data.error || 'Failed to save payment method');
      }
    } catch (err: unknown) {
      setMethodError(getErrorMessage(err, 'Failed to save payment method'));
    } finally {
      setMethodSaving(false);
    }
  };

  const handleToggleMethod = async (method: PaymentMethodItem, value: boolean) => {
    setMethodBusyId(method.id);
    try {
      const res = await subscriptionApi.updatePaymentMethod(method.id, { enabled: value });
      if (!res.data?.success) {
        toast.error('Failed to update payment method', res.data.error);
      } else {
        await loadSettings();
      }
    } catch (err: unknown) {
      toast.error('Failed to update payment method', getErrorMessage(err));
    } finally {
      setMethodBusyId(null);
    }
  };

  const handleDeleteMethod = async (method: PaymentMethodItem) => {
    const ok = await confirm({
      title: `Remove ${method.name}?`,
      confirmLabel: 'Remove',
      variant: 'destructive',
    });
    if (!ok) return;
    setMethodBusyId(method.id);
    try {
      const res = await subscriptionApi.deletePaymentMethod(method.id);
      if (res.data?.success) {
        toast.success('Method removed.');
        await loadSettings();
      } else {
        toast.error('Failed to remove payment method', res.data.error);
      }
    } catch (err: unknown) {
      toast.error('Failed to remove payment method', getErrorMessage(err));
    } finally {
      setMethodBusyId(null);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Loading subscription settings…
        </CardContent>
      </Card>
    );
  }

  if (error || !settings) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={AlertCircle}
            title="Could not load subscription settings"
            description={error || 'Please refresh and try again.'}
            action={{ label: 'Retry', onClick: loadSettings }}
            size="sm"
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" /> Subscription
            </CardTitle>
            <CardDescription>
              {settings.activeSubscribers} active subscriber{settings.activeSubscribers === 1 ? '' : 's'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
              <p className="text-sm font-medium">Enable subscription</p>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            {saveError && (
              <div
                className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                role="alert"
                aria-live="assertive"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {saveError}
              </div>
            )}

            {enabled && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="sub-price">Monthly price (USD)</Label>
                    <Input
                      id="sub-price"
                      type="text"
                      inputMode="decimal"
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      placeholder="2.00"
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sub-period">Subscription period (days)</Label>
                    <Input
                      id="sub-period"
                      type="text"
                      inputMode="numeric"
                      value={periodDays}
                      onChange={(e) => setPeriodDays(e.target.value)}
                      placeholder="30"
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sub-trial-days">Free trial length (days)</Label>
                    <Input
                      id="sub-trial-days"
                      type="text"
                      inputMode="numeric"
                      value={trialDays}
                      onChange={(e) => setTrialDays(e.target.value)}
                      disabled={!trialEnabled}
                      placeholder="1"
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
                  <p className="text-sm font-medium">Free trial</p>
                  <Switch
                    checked={trialEnabled}
                    onCheckedChange={(v) => {
                      setTrialEnabled(v);
                      if (!v) setTrialDays('0');
                      else if (trialDays === '0') setTrialDays('1');
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sub-instructions">Payment instructions</Label>
                  <Textarea
                    id="sub-instructions"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Instructions for users on how to pay."
                    rows={4}
                    maxLength={5000}
                  />
                </div>
              </>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {settings.updatedBy ? `Last updated by ${settings.updatedBy}` : ''} {settings.updatedBy && '·'}{' '}
                {new Date(settings.updatedAt).toLocaleString()}
              </p>
              <Button onClick={handleSave} loading={saving} disabled={saving}>
                <Save className="h-4 w-4" /> Save Settings
              </Button>
            </div>
          </CardContent>
        </Card>

        {enabled && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-primary" /> Wallets
                </CardTitle>
                <Button variant="outline" size="sm" onClick={openCreateMethod}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {settings.paymentMethods.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No wallets yet"
                  size="sm"
                />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Currency</TableHead>
                        <TableHead>Network</TableHead>
                        <TableHead>Wallet address</TableHead>
                        <TableHead>Enabled</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {settings.paymentMethods.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="text-sm font-medium">{m.name}</TableCell>
                          <TableCell>
                            <Badge variant="secondary">{m.currency}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{m.network}</Badge>
                          </TableCell>
                          <TableCell className="max-w-[180px] truncate font-mono text-xs" title={m.walletAddress}>
                            {m.walletAddress}
                          </TableCell>
                          <TableCell>
                            <Switch
                              size="sm"
                              checked={m.enabled}
                              onCheckedChange={(v) => handleToggleMethod(m, v)}
                              disabled={methodBusyId === m.id}
                              aria-label={`Toggle ${m.name}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEditMethod(m)}
                                aria-label={`Edit ${m.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => handleDeleteMethod(m)}
                                disabled={methodBusyId === m.id}
                                aria-label={`Remove ${m.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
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
        )}
      </div>

      <Dialog
        open={!!methodDialog}
        onOpenChange={(o) => {
          if (!o) setMethodDialog(null);
        }}
        size="lg"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              {methodDialog?.mode === 'create' ? 'Add Wallet' : 'Edit Wallet'}
            </DialogTitle>
            <DialogDescription>Select your payment method</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {methodError && (
              <div
                className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                role="alert"
                aria-live="assertive"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {methodError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="method-name">Name</Label>
                <Input
                  id="method-name"
                  type="text"
                  value={methodForm.name}
                  onChange={(e) => setMethodForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Name"
                  maxLength={60}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="method-sort">Sort order</Label>
                <Input
                  id="method-sort"
                  type="text"
                  inputMode="numeric"
                  value={methodForm.sortOrder}
                  onChange={(e) => setMethodForm((f) => ({ ...f, sortOrder: e.target.value }))}
                  placeholder="0"
                  className="tabular-nums"
                  maxLength={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="method-currency">Currency</Label>
                <Input
                  id="method-currency"
                  type="text"
                  value={methodForm.currency}
                  onChange={(e) => setMethodForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
                  placeholder="Currency"
                  maxLength={20}
                  className="uppercase"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="method-network">Network</Label>
                <Input
                  id="method-network"
                  type="text"
                  value={methodForm.network}
                  onChange={(e) => setMethodForm((f) => ({ ...f, network: e.target.value.toUpperCase() }))}
                  placeholder="Network"
                  maxLength={30}
                  className="uppercase"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="method-wallet">Wallet address</Label>
              <Input
                id="method-wallet"
                type="text"
                value={methodForm.walletAddress}
                onChange={(e) => setMethodForm((f) => ({ ...f, walletAddress: e.target.value.trim() }))}
                placeholder="Wallet address"
                className="font-mono text-sm"
                spellCheck={false}
                autoComplete="off"
                maxLength={256}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
              <p className="text-sm font-medium">Enabled</p>
              <Switch
                checked={methodForm.enabled}
                onCheckedChange={(v) => setMethodForm((f) => ({ ...f, enabled: v }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setMethodDialog(null)} disabled={methodSaving}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveMethod} loading={methodSaving} disabled={methodSaving}>
              {methodDialog?.mode === 'create' ? (
                <Plus className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle className="h-3.5 w-3.5" />
              )}
              {methodDialog?.mode === 'create' ? 'Add' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </>
  );
}
