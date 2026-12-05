import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Eye, EyeOff, Shield, Sun, Moon, Monitor, Zap, Lock, Activity } from 'lucide-react';

const LOCKOUT_DISPLAY_MS = 60000;

const HIGHLIGHTS = [
  { icon: Zap, label: 'Real-time', desc: 'Live device telemetry' },
  { icon: Lock, label: 'Secure', desc: 'End-to-end encrypted' },
  { icon: Activity, label: 'Scalable', desc: 'Fleet-ready' },
];

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const lockoutTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { login, isLoading, error, clearError } = useAuthStore();
  const { resolvedTheme, setTheme, theme } = useThemeStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (isLockedOut) {
      setLockoutRemaining(LOCKOUT_DISPLAY_MS / 1000);
      lockoutTimerRef.current = setInterval(() => {
        setLockoutRemaining((s) => (s <= 1 ? 0 : s - 1));
      }, 1000);
    }
    return () => {
      if (lockoutTimerRef.current) {
        clearInterval(lockoutTimerRef.current);
        lockoutTimerRef.current = null;
      }
    };
  }, [isLockedOut]);

  useEffect(() => {
    if (isLockedOut && lockoutRemaining === 0) {
      setIsLockedOut(false);
      clearError();
    }
  }, [isLockedOut, lockoutRemaining, clearError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setIsLockedOut(false);
    const success = await login(username, password);
    if (success) {
      navigate('/');
    } else {
      const currentError = useAuthStore.getState().error;
      if (currentError?.includes('Too many') || currentError?.includes('locked') || currentError?.includes('429')) {
        setIsLockedOut(true);
      }
    }
  };

  const cycleTheme = () => {
    const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
    setTheme(next);
  };

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun;
  const passwordStrength = password.length;
  const strengthLabel =
    passwordStrength === 0 ? '' : passwordStrength < 4 ? 'Weak' : passwordStrength < 8 ? 'Fair' : 'Strong';
  const strengthColor =
    passwordStrength === 0
      ? ''
      : passwordStrength < 4
        ? 'bg-destructive'
        : passwordStrength < 8
          ? 'bg-warning'
          : 'bg-success';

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

      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-2xl border border-hairline bg-card/80 backdrop-blur-xl shadow-elevation-4 animate-scale-in md:grid-cols-2">
        {}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-primary/10 via-card to-live/5 p-8 md:flex">
          <div className="pointer-events-none absolute inset-0 bg-grid bg-grid-fade opacity-30" aria-hidden="true" />

          <div className="relative">
            <div className="flex items-center gap-2.5">
              <div className="relative h-9 w-9">
                <div className="absolute inset-0 rounded-lg bg-primary/30 blur-md" />
                <img src="/favicon.svg" alt="Fason" className="relative h-9 w-9" />
              </div>
              <span className="text-lg font-semibold tracking-tight">Fason</span>
            </div>
          </div>

          <div className="relative space-y-4">
            <h1 className="text-2xl font-bold leading-tight tracking-tight">
              Command center for
              <br />
              connected devices
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Every device in one place, ready to control.
            </p>
            <div className="space-y-2 pt-2">
              {HIGHLIGHTS.map((h) => (
                <div key={h.label} className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-hairline bg-card/60 backdrop-blur-sm">
                    <h.icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-medium leading-tight">{h.label}</p>
                    <p className="text-[11px] leading-tight text-muted-foreground">{h.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative text-[11px] text-muted-foreground">
            By signing in you agree to the system usage policy.
          </div>
        </div>

        {}
        <div className="flex flex-col justify-center p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-center gap-2 text-center md:hidden">
            <div className="relative h-12 w-12">
              <div className="absolute inset-0 rounded-xl bg-primary/30 blur-md" />
              <img src="/favicon.svg" alt="Fason" className="relative h-12 w-12 rounded-xl shadow-glow" />
            </div>
          </div>

          <div className="mb-6 space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">Welcome back</h2>
            <p className="text-sm text-muted-foreground">Sign in to access your control panel</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                className={`flex items-start gap-2 rounded-md border p-3 text-sm animate-in-fast ${isLockedOut ? 'border-warning/30 bg-warning/10 text-warning' : 'border-destructive/30 bg-destructive/10 text-destructive'}`}
                role={isLockedOut ? 'status' : 'alert'}
                aria-live={isLockedOut ? 'polite' : 'assertive'}
              >
                <Shield className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{error}</span>
                {isLockedOut && lockoutRemaining > 0 && (
                  <span className="font-mono text-xs" aria-label={`Try again in ${lockoutRemaining} seconds`}>
                    {Math.floor(lockoutRemaining / 60)}:{String(lockoutRemaining % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="username">Username or Email</Label>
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
                  autoComplete="current-password"
                  className="pr-10"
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
                    style={{ width: `${Math.min(100, (passwordStrength / 12) * 100)}%` }}
                  />
                </div>
              )}
            </div>

            <Button type="submit" disabled={isLoading || isLockedOut} loading={isLoading} className="w-full" size="lg">
              {isLockedOut ? 'Locked. Try again later' : 'Sign In'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
