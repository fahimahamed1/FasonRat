import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Eye,
  EyeOff,
  CheckCircle2,
  Loader2,
  Copy,
  AlertCircle,
  Shield,
  ArrowRight,
  ArrowLeft,
  Lock,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import { copyToClipboard } from '@/shared/utils';
import { cn } from '@/shared/utils';

interface SetupSteps {
  admin: boolean;
  deviceSecret: boolean;
}

interface SetupStatus {
  complete: boolean;
  steps: SetupSteps;
}

type Step = 'welcome' | 'admin' | 'device' | 'review' | 'done';

const STEP_META: { key: Step; label: string; desc: string }[] = [
  { key: 'welcome', label: 'Welcome', desc: 'Get started' },
  { key: 'admin', label: 'Admin', desc: 'Create account' },
  { key: 'device', label: 'Secret', desc: 'Device auth' },
  { key: 'review', label: 'Review', desc: 'Confirm' },
];

export default function SetupPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('welcome');
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');

  const [deviceSecretMode, setDeviceSecretMode] = useState<'generate' | 'manual'>('generate');
  const [deviceSecret, setDeviceSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/setup/status')
      .then((res) => {
        if (cancelled) return;
        setStatus(res.data.data);
        if (res.data.data.complete) {
          navigate('/login', { replace: true });
          return;
        }
        if (res.data.data.steps.admin) setStep('device');
      })
      .catch(() => {
        if (cancelled) return;
        setError('Failed to check setup status');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  function handleAdminNext(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (username.length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      setError('Username can only contain letters, numbers, and underscores');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setStep('device');
  }

  function handleDeviceNext() {
    setError(null);

    if (deviceSecretMode === 'manual') {
      if (deviceSecret.length < 8) {
        setError('Device secret must be at least 8 characters');
        return;
      }
      if (/[\r\n=]/.test(deviceSecret)) {
        setError("Device secret must not contain newlines or '=' characters");
        return;
      }
    }

    setStep('review');
  }

  interface CompletePayload {
    admin: { username: string; email: string; password: string };
    deviceSecret?: string;
    generateDeviceSecret?: boolean;
  }

  async function handleComplete() {
    setError(null);
    setSubmitting(true);

    try {
      const payload: CompletePayload = {
        admin: { username, email, password },
      };

      if (deviceSecretMode === 'generate') {
        payload.generateDeviceSecret = true;
        setDeviceSecret('');
      } else if (deviceSecretMode === 'manual') {
        payload.deviceSecret = deviceSecret;
      }

      const res = await axios.post('/api/setup/complete', payload);

      if (deviceSecretMode === 'generate' && res?.data?.data?.deviceSecret) {
        setDeviceSecret(res.data.data.deviceSecret);
      }
      setStep('done');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      const msg = e?.response?.data?.error || 'Setup failed. Try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const steps = ['welcome', 'admin', 'device', 'review'] as const;
  const currentIdx = steps.indexOf(step as (typeof steps)[number]);

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background p-4">
      <div className="pointer-events-none absolute inset-0 bg-grid bg-grid-fade opacity-30" />
      <div className="pointer-events-none absolute inset-0 bg-radial-glow" />
      <div className="pointer-events-none absolute -top-40 right-1/4 h-96 w-96 rounded-full bg-primary/10 blur-[100px]" />

      <div className="relative w-full max-w-3xl">
        <div className="overflow-hidden rounded-2xl border border-hairline bg-card/80 backdrop-blur-xl shadow-elevation-3">
          <div className="flex flex-col md:flex-row">
            <div className="hidden w-64 shrink-0 flex-col justify-between border-r border-hairline bg-muted/30 p-6 md:flex">
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="relative h-8 w-8">
                    <div className="absolute inset-0 rounded-lg bg-primary/30 blur-md" />
                    <img src="/favicon.svg" alt="Fason" className="relative h-8 w-8" />
                  </div>
                  <span className="text-base font-semibold tracking-tight">Fason</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">Initial Setup</p>
              </div>

              <div className="space-y-1 py-6">
                {STEP_META.filter((s) => s.key !== 'welcome').map((s, idx) => {
                  const stepIdx = idx + 1;
                  const active = stepIdx === currentIdx;
                  const done = stepIdx < currentIdx || step === 'done';
                  return (
                    <div key={s.key} className="group flex items-center gap-3">
                      <div
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-all duration-150 ease-out active:scale-95',
                          done
                            ? 'border-primary bg-primary text-primary-foreground shadow-elevation-1'
                            : active
                              ? 'border-primary text-primary shadow-elevation-1'
                              : 'border-hairline text-muted-foreground hover:border-primary/40',
                        )}
                      >
                        {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : stepIdx}
                      </div>
                      <div className="min-w-0">
                        <p
                          className={cn(
                            'text-sm font-medium transition-colors',
                            active || done ? 'text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          {s.label}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{s.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-md border border-hairline bg-card p-2.5 text-[11px] text-muted-foreground">
                <p className="font-medium text-foreground">Need help?</p>
                <p className="mt-1 leading-relaxed">Configure environment variables in .env and restart.</p>
              </div>
            </div>

            <div className="flex-1 p-6 sm:p-8">
              <div className="mb-6 flex flex-col items-center gap-2 text-center md:hidden">
                <div className="relative h-10 w-10">
                  <div className="absolute inset-0 rounded-xl bg-primary/30 blur-md" />
                  <img src="/favicon.svg" alt="Fason" className="relative h-10 w-10 rounded-xl" />
                </div>
              </div>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{error}</span>
                </div>
              )}

              {step === 'welcome' && (
                <div className="animate-in space-y-6">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight">Welcome to Fason</h1>
                    <p className="text-sm text-muted-foreground">A few steps and you are done.</p>
                  </div>
                  <div className="space-y-2 stagger">
                    <SetupStepRow done={status?.steps.admin} label="Create admin account" icon={Shield} />
                    <SetupStepRow done={status?.steps.deviceSecret} label="Configure device secret" icon={Lock} />
                  </div>
                  <div className="rounded-md border border-hairline bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">No config needed</p>
                    <p className="mt-1.5">
                      The panel URL is auto-detected, nothing to configure.
                    </p>
                  </div>
                  <Button
                    className="w-full"
                    size="lg"
                    onClick={() => setStep(status?.steps.admin ? 'device' : 'admin')}
                  >
                    {status?.steps.admin ? 'Continue Setup' : 'Get Started'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {step === 'admin' && (
                <form onSubmit={handleAdminNext} className="animate-in space-y-4">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight">Create admin account</h1>
                    <p className="text-sm text-muted-foreground">Create the admin account for this panel.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      type="text"
                      placeholder="Username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      autoFocus
                      autoComplete="username"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="Email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Min 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="pr-10"
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">Confirm Password</Label>
                    <Input
                      id="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Password again"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button type="button" variant="outline" onClick={() => setStep('welcome')} className="flex-1">
                      <ArrowLeft className="h-4 w-4" /> Back
                    </Button>
                    <Button type="submit" className="flex-1">
                      Next <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </form>
              )}

              {step === 'device' && (
                <div className="animate-in space-y-4">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight">Device secret</h1>
                    <p className="text-sm text-muted-foreground">
                      Used to authenticate devices connecting to the server.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeviceSecretMode('generate')}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-all duration-150 ease-out active:scale-[0.98]',
                      deviceSecretMode === 'generate'
                        ? 'border-primary bg-primary/5 shadow-elevation-1'
                        : 'border-hairline hover:border-primary/50 hover:shadow-elevation-1',
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                        deviceSecretMode === 'generate'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {deviceSecretMode === 'generate' ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">Auto-generate</span>
                        <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          RECOMMENDED
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        A secure secret will be generated on completion.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeviceSecretMode('manual')}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-all duration-150 ease-out active:scale-[0.98]',
                      deviceSecretMode === 'manual'
                        ? 'border-primary bg-primary/5 shadow-elevation-1'
                        : 'border-hairline hover:border-primary/50 hover:shadow-elevation-1',
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                        deviceSecretMode === 'manual'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {deviceSecretMode === 'manual' ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <KeyRound className="h-4 w-4" />
                      )}
                    </div>
                    <div className="flex-1">
                      <span className="text-sm font-medium">Enter manually</span>
                      <p className="mt-1 text-xs text-muted-foreground">Type your own secret (min 8 chars).</p>
                    </div>
                  </button>

                  {deviceSecretMode === 'manual' && (
                    <Input
                      type="text"
                      placeholder="Min 8 characters"
                      value={deviceSecret}
                      onChange={(e) => setDeviceSecret(e.target.value)}
                      className="font-mono text-sm"
                      autoFocus
                    />
                  )}

                  <div className="flex gap-2 pt-2">
                    <Button type="button" variant="outline" onClick={() => setStep('admin')} className="flex-1">
                      <ArrowLeft className="h-4 w-4" /> Back
                    </Button>
                    <Button type="button" onClick={handleDeviceNext} className="flex-1">
                      Next <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 'review' && (
                <div className="animate-in space-y-4">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight">Review & confirm</h1>
                    <p className="text-sm text-muted-foreground">Quick look at what you set before finishing.</p>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-hairline divide-y divide-hairline">
                    <ReviewRow label="Username" value={username} />
                    <ReviewRow label="Email" value={email} />
                    <ReviewRow label="Password" value="••••••••" />
                    <ReviewRow
                      label="Device Secret"
                      value={deviceSecretMode === 'generate' ? 'Auto-generated' : deviceSecret}
                    />
                  </div>
                  <div className="flex items-start gap-2 rounded-md border border-hairline bg-muted/30 p-3 text-xs text-muted-foreground">
                    <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <p>Save these somewhere safe, you need them to log in.</p>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep('device')}
                      className="flex-1"
                      disabled={submitting}
                    >
                      <ArrowLeft className="h-4 w-4" /> Back
                    </Button>
                    <Button type="button" onClick={handleComplete} className="flex-1" loading={submitting}>
                      Complete Setup
                    </Button>
                  </div>
                </div>
              )}

              {step === 'done' && (
                <div className="animate-in space-y-6 text-center">
                  <div className="relative mx-auto h-16 w-16">
                    <div className="absolute inset-0 rounded-full bg-success/20 blur-xl animate-pulse-soft" />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-success/30 bg-success/10">
                      <CheckCircle2 className="h-8 w-8 text-success" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight">Setup complete</h1>
                    <p className="text-sm text-muted-foreground">
                      Your server is ready. Log in with your admin credentials.
                    </p>
                  </div>
                  {deviceSecret ? (
                    <div className="rounded-lg border border-hairline bg-muted/30 p-3 text-left">
                      <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                        Your device secret (save this):
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 break-all font-mono text-xs text-foreground">
                          {showSecret ? deviceSecret : '•'.repeat(Math.min(deviceSecret.length, 32))}
                        </code>
                        <button
                          type="button"
                          onClick={() => setShowSecret(!showSecret)}
                          aria-label={showSecret ? 'Hide device secret' : 'Show device secret'}
                          className="text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                        >
                          {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(deviceSecret)}
                          aria-label="Copy device secret"
                          className="text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : deviceSecretMode === 'generate' ? (
                    <div className="rounded-lg border border-hairline bg-muted/30 p-3 text-left text-xs text-muted-foreground">
                      A device secret was generated for you, find it in Settings after you log in.
                    </div>
                  ) : null}
                  <Button className="w-full" size="lg" onClick={() => navigate('/login', { replace: true })}>
                    Go to Login <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SetupStepRow({ done, label, icon: Icon }: { done?: boolean; label: string; icon: React.ElementType }) {
  return (
    <div className="group flex items-center gap-3 rounded-md p-1 transition-colors hover:bg-accent/40">
      <div
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-md shrink-0 transition-transform duration-200 group-hover:scale-110',
          done ? 'bg-success/10' : 'bg-primary/10',
        )}
      >
        {done ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Icon className="h-4 w-4 text-primary" />}
      </div>
      <span className={cn('text-sm', done ? 'text-muted-foreground line-through' : 'text-foreground')}>{label}</span>
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2.5 transition-colors hover:bg-accent/40">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-right text-sm font-medium">{value}</span>
    </div>
  );
}
