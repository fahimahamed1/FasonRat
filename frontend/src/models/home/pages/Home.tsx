import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { authApi } from '@/models/auth/api';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Box,
  Check,
  Cloud,
  Hammer,
  LayoutGrid,
  Monitor,
  Moon,
  Play,
  Server,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Zap,
} from 'lucide-react';

const GITHUB_URL = 'https://github.com/fahimahamed1/FasonRat';

const FEATURES = [
  {
    icon: LayoutGrid,
    tile: 'bg-violet-500/15 text-violet-500',
    title: 'Device Dashboard',
    desc: 'Control and monitor your devices with ease.',
  },
  {
    icon: Play,
    tile: 'bg-emerald-500/15 text-emerald-500',
    title: 'Live Streams',
    desc: 'Access camera, microphone and screen streams.',
  },
  {
    icon: Hammer,
    tile: 'bg-orange-500/15 text-orange-500',
    title: 'APK Builder',
    desc: 'Create signed client APKs without Java.',
  },
  {
    icon: ShieldCheck,
    tile: 'bg-emerald-500/15 text-emerald-500',
    title: 'Granular Permissions',
    desc: 'Give precise access control for each feature.',
  },
  {
    icon: Cloud,
    tile: 'bg-sky-500/15 text-sky-500',
    title: 'Self-Hosted',
    desc: 'Run it on your own server, with no third-party cloud.',
  },
  {
    icon: Zap,
    tile: 'bg-violet-500/15 text-violet-500',
    title: 'And Much More',
    desc: 'Explore more powerful features inside.',
  },
];

const STEPS = [
  { icon: Server, title: 'Set Up Your Server', desc: 'Deploy FasonRat with a single command.' },
  { icon: Box, title: 'Build Your Client', desc: 'Create a signed APK in seconds.' },
  { icon: Smartphone, title: 'Connect Your Device', desc: 'Start managing immediately.' },
];

function scrollToFeatures() {
  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function DashboardMockup() {
  return (
    <div className="relative hidden lg:block" aria-hidden="true">
      <div className="absolute -top-16 right-0 h-72 w-72 rounded-full bg-primary/25 blur-[110px]" />
      <div className="absolute bottom-0 left-4 h-56 w-56 rounded-full bg-fuchsia-500/15 blur-[100px]" />

      <div className="relative rounded-t-xl border border-hairline bg-card/90 shadow-elevation-4 backdrop-blur">
        <div className="flex h-6 items-center gap-1.5 border-b border-hairline px-3">
          <span className="h-2 w-2 rounded-full bg-rose-400/80" />
          <span className="h-2 w-2 rounded-full bg-amber-400/80" />
          <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
        </div>
        <div className="flex">
          <div className="w-32 shrink-0 space-y-1 border-r border-hairline p-2.5">
            <div className="mb-2.5 flex items-center gap-1.5 px-1">
              <img src="/favicon.svg" alt="" className="h-4 w-4" />
              <span className="text-[10px] font-semibold">FasonRat</span>
            </div>
            {['Dashboard', 'Devices', 'Builder', 'Settings'].map((item, i) => (
              <div
                key={item}
                className={
                  i === 0
                    ? 'rounded-md bg-primary px-2 py-1 text-[9px] font-medium text-primary-foreground'
                    : 'rounded-md px-2 py-1 text-[9px] font-medium text-muted-foreground'
                }
              >
                {item}
              </div>
            ))}
          </div>
          <div className="min-w-0 flex-1 p-3">
            <p className="text-[11px] font-semibold">Dashboard</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[
                { n: '1', label: 'Device Online', tile: 'bg-emerald-500/15', icon: 'bg-emerald-500' },
                { n: '12', label: 'Commands', tile: 'bg-sky-500/15', icon: 'bg-sky-500' },
                { n: '0', label: 'Pending', tile: 'bg-violet-500/15', icon: 'bg-violet-500' },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border border-hairline bg-inset/60 p-2">
                  <span className={`flex h-4 w-4 items-center justify-center rounded ${s.tile}`}>
                    <span className={`h-1.5 w-1.5 rounded-[2px] ${s.icon}`} />
                  </span>
                  <p className="mt-1.5 text-sm font-bold leading-none tabular-nums">{s.n}</p>
                  <p className="mt-1 truncate text-[8px] text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <p className="text-[9px] font-medium">Recent Devices</p>
              <p className="text-[8px] text-primary">View All →</p>
            </div>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-hairline bg-inset/60 p-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/15">
                <Smartphone className="h-3 w-3 text-emerald-500" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-medium leading-none">Pixel 7</p>
                <p className="mt-0.5 text-[8px] text-muted-foreground">Online · 2 min ago</p>
              </div>
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[8px] font-medium text-emerald-500">
                <span className="h-1 w-1 rounded-full bg-emerald-500" /> Online
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-10 -right-7 w-24 rotate-6 rounded-[1.4rem] border-4 border-card bg-gradient-to-b from-primary/40 via-primary/15 to-card p-1 shadow-elevation-4">
        <div className="rounded-[1rem] bg-card px-2 pb-3 pt-4 text-center">
          <span className="mx-auto mb-2 block h-1 w-8 rounded-full bg-muted-foreground/30" />
          <img src="/favicon.svg" alt="" className="mx-auto h-8 w-8" />
          <p className="mt-1.5 text-[10px] font-semibold">FasonRat</p>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { isAuthenticated } = useAuthStore();
  const { resolvedTheme, setTheme, theme } = useThemeStore();
  const navigate = useNavigate();
  const [allowRegistration, setAllowRegistration] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authApi
      .registerStatus()
      .then((res) => {
        if (!cancelled) setAllowRegistration(res.data?.data?.enabled === true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const cycleTheme = () => {
    const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
    setTheme(next);
  };

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun;
  const getStarted = () => navigate(isAuthenticated ? '/' : allowRegistration ? '/register' : '/login');

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-background">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-grid bg-grid-fade opacity-30" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-radial-glow" aria-hidden="true" />

      <header className="sticky top-0 z-20 glass-strong safe-top">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/home" className="flex items-center gap-2.5" aria-label="FasonRat home">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="text-base font-semibold tracking-tight">FasonRat</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm md:flex" aria-label="Main">
            <Link to="/home" className="border-b-2 border-primary pb-0.5 font-medium text-foreground">
              Home
            </Link>
            <button
              onClick={scrollToFeatures}
              className="pb-0.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              Features
            </button>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="pb-0.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              Docs
            </a>
            <Link to="/developer" className="pb-0.5 text-muted-foreground transition-colors hover:text-foreground">
              About
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={cycleTheme}
              data-tooltip={theme === 'system' ? 'System theme' : theme === 'light' ? 'Light theme' : 'Dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card/80 text-foreground transition-colors hover:bg-accent hover:border-primary/30 active:scale-95"
              aria-label="Toggle theme"
            >
              {theme === 'system' ? <Monitor className="h-4 w-4" /> : <ThemeIcon className="h-4 w-4" />}
            </button>
            {isAuthenticated ? (
              <Button size="sm" onClick={() => navigate('/')}>
                Open dashboard
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                  Sign in
                </Button>
                <Button size="sm" onClick={getStarted}>
                  Get Started
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative">
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-12 sm:px-6 sm:pt-16 lg:pb-16">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="flex items-center gap-4">
                <span className="relative inline-block">
                  <span className="absolute inset-0 rounded-2xl bg-primary/30 blur-xl" aria-hidden="true" />
                  <img src="/favicon.svg" alt="FasonRat logo" className="relative h-14 w-14 rounded-2xl sm:h-16 sm:w-16" />
                </span>
                <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">FasonRat</h1>
              </div>
              <p className="mt-6 max-w-md text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
                Modern Android Remote Management Suite
              </p>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
                Powerful, secure and easy to use. Manage your Android devices with a beautiful web panel.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={getStarted}>
                  Get Started <ArrowRight className="h-4 w-4" />
                </Button>
                <Button size="lg" variant="outline" onClick={scrollToFeatures}>
                  Learn More
                </Button>
              </div>
            </div>
            <DashboardMockup />
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-semibold text-primary">
              <span className="h-px w-6 bg-primary/60" aria-hidden="true" />
              Platform Features
              <span className="h-px w-6 bg-primary/60" aria-hidden="true" />
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Everything you need to manage devices.</h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group rounded-xl border border-hairline bg-card p-5 shadow-elevation-1 transition-all hover:border-primary/40 hover:shadow-elevation-2"
              >
                <div className="flex items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${f.tile}`}>
                    <f.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="min-w-0 flex-1 text-sm font-semibold">{f.title}</h3>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/25 via-primary/10 to-transparent p-10">
              <span className="absolute left-10 top-8 h-1.5 w-1.5 rounded-full bg-primary/60" aria-hidden="true" />
              <span className="absolute right-16 top-16 h-1 w-1 rounded-full bg-primary/50" aria-hidden="true" />
              <span className="absolute bottom-12 left-16 h-1 w-1 rounded-full bg-primary/40" aria-hidden="true" />
              <span className="absolute bottom-8 right-24 h-1.5 w-1.5 rounded-full bg-primary/60" aria-hidden="true" />
              <div className="relative mx-auto flex h-44 w-44 items-center justify-center sm:h-52 sm:w-52">
                <span className="absolute inset-0 rounded-full bg-primary/25 blur-2xl" aria-hidden="true" />
                <span className="absolute inset-6 rounded-full border border-primary/30" aria-hidden="true" />
                <Shield className="relative h-24 w-24 text-primary drop-shadow-lg sm:h-28 sm:w-28" strokeWidth={1.4} />
                <span className="absolute right-10 top-10 flex h-8 w-8 items-center justify-center rounded-full bg-primary shadow-elevation-2">
                  <Check className="h-4 w-4 text-primary-foreground" />
                </span>
              </div>
            </div>
            <div>
              <p className="text-sm font-semibold text-primary">Why FasonRat?</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Secure. Private. Yours.</h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
                FasonRat is built for privacy. Keep your data on your own server with a lightweight,
                high-performance architecture.
              </p>
              <ul className="mt-6 space-y-3">
                {['No third-party services', 'Lightweight & Fast', 'Fully Customizable'].map((item) => (
                  <li key={item} className="flex items-center gap-2.5 text-sm font-medium">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary">
                      <Check className="h-3 w-3 text-primary-foreground" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Get Started in 3 Simple Steps</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="relative flex items-center gap-6 md:block">
                {i < STEPS.length - 1 && (
                  <ArrowRight
                    className="absolute -right-5 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-muted-foreground/60 md:block"
                    aria-hidden="true"
                  />
                )}
                <div className="relative w-full rounded-xl border border-hairline bg-card px-5 pb-6 pt-8 text-center shadow-elevation-1">
                  <span className="absolute -top-3.5 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-elevation-2">
                    {i + 1}
                  </span>
                  <s.icon className="mx-auto h-7 w-7 text-primary" strokeWidth={1.6} />
                  <h3 className="mt-3 text-sm font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-primary via-primary/90 to-fuchsia-600/80 p-8 shadow-elevation-3 sm:p-10">
            <span className="absolute -right-10 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
            <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:justify-between sm:text-left">
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Zap className="h-7 w-7 text-white" />
                </span>
                <div>
                  <h2 className="text-xl font-bold text-white sm:text-2xl">Ready to get started?</h2>
                  <p className="mt-1 text-sm text-white/80">
                    Join FasonRat today and take control of your Android devices.
                  </p>
                </div>
              </div>
              <Button
                size="lg"
                onClick={getStarted}
                className="shrink-0 bg-white text-neutral-900 hover:bg-white/90 hover:text-neutral-900"
              >
                Get Started <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-card/40">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <p className="text-sm font-medium">
              FasonRat <span className="ml-1 text-xs font-normal text-muted-foreground">v4.1.0</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              Documentation
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              GitHub
            </a>
            <Link to="/developer" className="transition-colors hover:text-foreground">
              Contact
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            Made with <span className="text-destructive">❤</span> by Fahim Ahamed
          </p>
        </div>
      </footer>
    </div>
  );
}
