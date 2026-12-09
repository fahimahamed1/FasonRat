import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { APP_VERSION, PROJECT_CONFIG } from '@/config/version';
import { authApi } from '@/models/auth/api';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Boxes,
  Check,
  Hammer,
  LayoutDashboard,
  Monitor,
  Moon,
  Radio,
  Server,
  ShieldCheck,
  Smartphone,
  Sun,
  Zap,
} from 'lucide-react';

const FEATURES = [
  {
    icon: LayoutDashboard,
    tile: 'bg-violet-500/15 text-violet-500',
    title: 'Device Dashboard',
    desc: 'Every module in one place per device: SMS, calls, contacts, files, camera, GPS and apps.',
  },
  {
    icon: Radio,
    tile: 'bg-emerald-500/15 text-emerald-500',
    title: 'Live Streams',
    desc: 'Camera, microphone and screen stream straight into the panel over Socket.IO binary frames.',
  },
  {
    icon: Hammer,
    tile: 'bg-orange-500/15 text-orange-500',
    title: 'APK Builder',
    desc: 'Enter your server URL and app identity, download a signed APK. No Java toolchain needed.',
  },
  {
    icon: ShieldCheck,
    tile: 'bg-emerald-500/15 text-emerald-500',
    title: 'Granular Permissions',
    desc: 'Every tab and command is a separate permission, assigned per user.',
  },
  {
    icon: Boxes,
    tile: 'bg-sky-500/15 text-sky-500',
    title: 'Self-Hosted',
    desc: 'One Node.js process, built-in SQLite, one port. Nothing touches someone else\'s cloud.',
  },
  {
    icon: Zap,
    tile: 'bg-violet-500/15 text-violet-500',
    title: 'Device Actions',
    desc: 'Keylogger, HVNC, unlock, screen control and app visibility.',
  },
];

const STEPS = [
  {
    icon: Server,
    title: 'Deploy the Panel',
    desc: 'One Docker command or one Node process. The setup wizard creates your admin account.',
  },
  {
    icon: Hammer,
    title: 'Build the Client',
    desc: 'Open the Builder, enter your server URL and app identity, download the signed APK.',
  },
  {
    icon: Smartphone,
    title: 'Connect a Device',
    desc: 'Install the APK and it shows up online within seconds.',
  },
];

const WHY_POINTS = [
  'Built-in secure database',
  'Single process, lightweight, modern',
  'Per user access control',
  'MIT licensed and customizable',
];

function scrollToFeatures() {
  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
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
              <span className="text-[10px] font-semibold">{PROJECT_CONFIG.name}</span>
            </div>
            {['Dashboard', 'Devices', 'Builder', 'Permissions'].map((item, i) => (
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

      <div className="absolute -bottom-10 -right-7 w-24 rotate-6">
        <div className="hero-float rounded-[1.4rem] border-4 border-card bg-gradient-to-b from-primary/40 via-primary/15 to-card p-1 shadow-elevation-4">
          <div className="rounded-[1rem] bg-card px-2 pb-3 pt-4 text-center">
            <span className="mx-auto mb-2 block h-1 w-8 rounded-full bg-muted-foreground/30" />
            <img src="/favicon.svg" alt="" className="mx-auto h-8 w-8" />
            <p className="mt-1.5 text-[10px] font-semibold">{PROJECT_CONFIG.name}</p>
          </div>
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
          <Link to="/home" className="flex items-center gap-2.5" aria-label={`${PROJECT_CONFIG.name} home`}>
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="font-display text-base font-semibold tracking-tight">{PROJECT_CONFIG.name}</span>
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
              href={PROJECT_CONFIG.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pb-0.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              GitHub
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
                {allowRegistration && (
                  <Button size="sm" onClick={() => navigate('/register')}>
                    Get Started
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative">
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-14">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="hero-enter flex items-center gap-4" style={{ animationDelay: '0ms' }}>
                <span className="relative inline-block">
                  <span className="absolute inset-0 bg-primary/30 blur-xl" aria-hidden="true" />
                  <img
                    src="/favicon.svg"
                    alt={`${PROJECT_CONFIG.name} logo`}
                    className="relative h-14 w-14 sm:h-16 sm:w-16"
                  />
                </span>
                <h1 className="font-display text-5xl font-bold tracking-tight sm:text-6xl">{PROJECT_CONFIG.name}</h1>
              </div>
              <p
                className="hero-enter mt-6 max-w-md font-display text-2xl font-bold leading-snug tracking-tight sm:text-3xl"
                style={{ animationDelay: '90ms' }}
              >
                {PROJECT_CONFIG.tagline}
              </p>
              <p
                className="hero-enter mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base"
                style={{ animationDelay: '180ms' }}
              >
                A powerful web dashboard to manage connected devices, build your client APK, and keep
                everything secure in one place.
              </p>
              <div
                className="hero-enter mt-8 flex flex-wrap items-center gap-3"
                style={{ animationDelay: '270ms' }}
              >
                {isAuthenticated ? (
                  <Button size="lg" onClick={() => navigate('/')}>
                    <LayoutDashboard className="h-4 w-4" /> Open dashboard
                  </Button>
                ) : (
                  <Button size="lg" onClick={getStarted}>
                    Get Started <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
                <Button size="lg" variant="outline" onClick={scrollToFeatures}>
                  View Features
                </Button>
              </div>
              <p className="hero-enter mt-4 text-xs text-muted-foreground" style={{ animationDelay: '360ms' }}>
                Node.js · Built-in Database · {PROJECT_CONFIG.license} licensed
              </p>
            </div>
            <div className="hero-enter" style={{ animationDelay: '200ms' }}>
              <DashboardMockup />
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:px-6 sm:py-12">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-semibold text-primary">
              <span className="h-px w-6 bg-primary/60" aria-hidden="true" />
              Platform Features
              <span className="h-px w-6 bg-primary/60" aria-hidden="true" />
            </p>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Everything you need to manage devices.
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={(i % 3) * 70}>
                <div className="group h-full rounded-xl border border-hairline bg-card p-5 shadow-elevation-1 transition-all hover:-translate-y-1 hover:border-primary/40 hover:shadow-elevation-2">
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
              </Reveal>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-primary">Why {PROJECT_CONFIG.name}?</p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">Secure. Private. Yours.</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Runs on your own server, keeping your dashboard, APK builder, and device connections
              under your control.
            </p>
            <ul className="mt-6 grid gap-3 text-left sm:grid-cols-2">
              {WHY_POINTS.map((item) => (
                <li key={item} className="flex items-center gap-2.5 text-sm font-medium">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary">
                    <Check className="h-3 w-3 text-primary-foreground" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-12">
          <Reveal className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Get Ready Today</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              No JDK, no build agents, no external database — start with one command.
            </p>
          </Reveal>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 90}>
                <div className="relative flex items-center gap-6 md:block">
                  {i < STEPS.length - 1 && (
                    <ArrowRight
                      className="absolute -right-5 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-muted-foreground/60 md:block"
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative w-full rounded-xl border border-hairline bg-card px-5 pb-6 pt-8 text-center shadow-elevation-1 transition-all hover:-translate-y-1 hover:border-primary/40 hover:shadow-elevation-2">
                    <span className="absolute -top-3.5 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-primary font-display text-xs font-bold text-primary-foreground shadow-elevation-2">
                      {i + 1}
                    </span>
                    <s.icon className="mx-auto h-7 w-7 text-primary" strokeWidth={1.6} />
                    <h3 className="mt-3 text-sm font-semibold">{s.title}</h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{s.desc}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-card/40">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <p className="text-sm font-medium">
              {PROJECT_CONFIG.name} <span className="ml-1 text-xs font-normal text-muted-foreground">{APP_VERSION}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <a
              href={PROJECT_CONFIG.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              GitHub
            </a>
            {PROJECT_CONFIG.developer.socials.map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-foreground"
              >
                {s.label}
              </a>
            ))}
            <Link to="/developer" className="transition-colors hover:text-foreground">
              About
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            {PROJECT_CONFIG.license} licensed · Made by {PROJECT_CONFIG.developer.name}
          </p>
        </div>
      </footer>
    </div>
  );
}
