import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { authApi } from '@/models/auth/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Eye,
  EyeOff,
  Shield,
  Sun,
  Moon,
  Monitor,
  AlertCircle,
  ArrowLeft,
} from 'lucide-react';

type RegisterStatusState = 'loading' | 'enabled' | 'disabled' | 'error';

interface SignupSubscriptionInfo {
  enabled: boolean;
  trialEnabled: boolean;
  trialDays: number;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const { register, isLoading, error, clearError } = useAuthStore();
  const { resolvedTheme, setTheme, theme } = useThemeStore();

  const [status, setStatus] = useState<RegisterStatusState>('loading');
  const [subscriptionInfo, setSubscriptionInfo] = useState<SignupSubscriptionInfo | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    authApi
      .registerStatus()
      .then((res) => {
        if (cancelled) return;
        setStatus(res.data?.data?.enabled === true ? 'enabled' : 'disabled');
        const sub = res.data?.data?.subscription;
        if (sub && typeof sub === 'object') {
          setSubscriptionInfo({
            enabled: sub.enabled === true,
            trialEnabled: sub.trialEnabled === true,
            trialDays: Number(sub.trialDays) || 0,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setFormError(null);
    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(trimmedUsername)) {
      setFormError('Username must be 3-30 characters (letters, numbers and underscores only)');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Enter a valid email address');
      return;
    }
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match');
      return;
    }
    const success = await register(trimmedUsername, trimmedEmail, password);
    if (success) {
      navigate('/');
    }
  };

  const cycleTheme = () => {
    const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
    setTheme(next);
  };

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun;
  const passwordStrength = password.length;
  const strengthLabel =
    passwordStrength === 0 ? '' : passwordStrength < 8 ? 'Weak' : passwordStrength < 12 ? 'Fair' : 'Strong';
  const strengthColor =
    passwordStrength === 0
      ? ''
      : passwordStrength < 8
        ? 'bg-destructive'
        : passwordStrength < 12
          ? 'bg-warning'
          : 'bg-success';

  const displayedError = formError || error;

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background p-4">
      <div className="pointer-events-none absolute inset-0 bg-grid bg-grid-fade opacity-30" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 bg-radial-glow" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-40 right-1/4 h-96 w-96 rounded-full bg-primary/10 blur-[100px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 left-1/4 h-96 w-96 rounded-full bg-live/5 blur-[100px]"
        aria-hidden="true"
      />

      <button
        onClick={cycleTheme}
        data-tooltip={theme === 'system' ? 'System theme' : theme === 'light' ? 'Light theme' : 'Dark theme'}
        className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card/80 text-foreground backdrop-blur-sm transition-colors hover:bg-accent hover:border-primary/30 active:scale-95 safe-top safe-right"
        aria-label="Toggle theme"
      >
        {theme === 'system' ? <Monitor className="h-4 w-4" /> : <ThemeIcon className="h-4 w-4" />}
      </button>

      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-hairline bg-card/80 backdrop-blur-xl shadow-elevation-4 animate-scale-in">
        <div className="flex flex-col justify-center p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-center gap-2 text-center md:hidden">
            <div className="relative h-12 w-12">
              <div className="absolute inset-0 rounded-xl bg-primary/30 blur-md" />
              <img src="/favicon.svg" alt="Fason" className="relative h-12 w-12 rounded-xl shadow-glow" />
            </div>
          </div>

          {status === 'loading' && (
            <div className="flex flex-col items-center gap-3 py-12" role="status" aria-live="polite">
              <div className="relative h-8 w-8" aria-hidden="true">
                <div className="absolute inset-0 rounded-full bg-primary/20 blur-md" />
                <div className="relative h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
              <p className="text-sm text-muted-foreground">Checking registration availability…</p>
            </div>
          )}

          {status === 'disabled' && (
            <div className="space-y-4 py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-hairline bg-muted/60">
                <Shield className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold tracking-tight">Registration is disabled</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  New account registration is currently turned off. Ask an administrator to create an account for
                  you or enable registration in Settings.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('/login')}>
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to login
              </Button>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4 py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-hairline bg-muted/60">
                <AlertCircle className="h-6 w-6 text-warning" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold tracking-tight">Can't reach the server</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Registration availability could not be verified. Check your connection and try again.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setRetryCount((c) => c + 1)}>
                Retry
              </Button>
            </div>
          )}

          {status === 'enabled' && (
            <>
              <div className="mb-6 space-y-1">
                <h2 className="text-xl font-semibold tracking-tight">Create your account</h2>
                <p className="text-sm text-muted-foreground">Create an account to access your dashboard.</p>
              </div>

              {subscriptionInfo?.enabled && (
                <div className="mb-4 rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success" role="note">
                  {subscriptionInfo.trialEnabled && subscriptionInfo.trialDays > 0
                    ? `Enjoy a ${subscriptionInfo.trialDays} day free trial, and choose a plan afterward.`
                    : 'A paid subscription is required to use.'}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {displayedError && (
                  <div
                    className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <Shield className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{displayedError}</span>
                  </div>
                )}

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
                    maxLength={30}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    maxLength={254}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="password"
                    hint={
                      strengthLabel ? (
                        <span
                          className={
                            strengthLabel === 'Weak'
                              ? 'text-destructive'
                              : strengthLabel === 'Fair'
                                ? 'text-warning'
                                : 'text-success'
                          }
                        >
                          {strengthLabel}
                        </span>
                      ) : undefined
                    }
                  >
                    Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      className="pr-10"
                      maxLength={128}
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {passwordStrength > 0 && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div
                        className={`h-full transition-all duration-300 ease-out ${strengthColor}`}
                        style={{ width: `${Math.min(100, (passwordStrength / 16) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="confirm"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      className="pr-10"
                      maxLength={128}
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  loading={isLoading}
                  className="w-full"
                  size="lg"
                >
                  Create Account
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
