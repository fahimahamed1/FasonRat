import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { authApi } from '@/models/auth/api';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Bot,
  Boxes,
  Hammer,
  LayoutDashboard,
  Monitor,
  Moon,
  Radio,
  Shield,
  Sun,
  Terminal,
} from 'lucide-react';

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: 'Device dashboard',
    desc: 'SMS, calls, contacts, files, camera, GPS, apps and more, one page per device.',
  },
  {
    icon: Bot,
    title: 'Telegram bot',
    desc: 'Optional. It answers from chat under the same permissions and sends files and alerts your way.',
  },
  {
    icon: Radio,
    title: 'Live streams',
    desc: 'Camera, microphone and screen stream straight into the panel over Socket.IO.',
  },
  {
    icon: Hammer,
    title: 'APK builder',
    desc: 'Set your server URL and app identity, download a signed client. No Java toolchain.',
  },
  {
    icon: Shield,
    title: 'Granular permissions',
    desc: 'Every tab and command is a separate permission, assigned per user.',
  },
  {
    icon: Boxes,
    title: 'Self-hosted',
    desc: 'One Node.js process, built-in SQLite, one port. No third-party cloud.',
  },
];

const STEPS = [
  {
    title: 'Deploy the panel',
    desc: 'One Docker command or one Node process. The setup wizard creates your admin account.',
  },
  {
    title: 'Build the client',
    desc: 'Open the Builder, enter your server URL and app identity, download the signed APK.',
  },
  {
    title: 'Connect a device',
      desc: 'Install the APK and it shows up online within seconds.',
  },
];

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

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-background">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-grid bg-grid-fade opacity-30" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-radial-glow" aria-hidden="true" />

      <header className="sticky top-0 z-20 glass-strong safe-top">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/home" className="flex items-center gap-2.5" aria-label="Fason home">
            <span className="relative h-8 w-8">
              <span className="absolute inset-0 rounded-lg bg-primary/25 blur-md" aria-hidden="true" />
              <img src="/favicon.svg" alt="" className="relative h-8 w-8" />
            </span>
            <span className="text-base font-semibold tracking-tight">Fason</span>
            <span className="hidden rounded-full border border-hairline bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">
              v4.1.0
            </span>
          </Link>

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
                Open dashboard <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                  Sign in
                </Button>
                {allowRegistration && (
                  <Button size="sm" onClick={() => navigate('/register')}>
                    Get started
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative">
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mx-auto flex w-fit items-center gap-2 rounded-full border border-hairline bg-card/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-elevation-1">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-pulse-live rounded-full bg-live" />
              </span>
              Self-hosted Android device management
            </p>
            <h1 className="mt-6 text-4xl font-bold leading-[1.1] tracking-tight sm:text-6xl">
              Your devices, your server,
              <br />
              <span className="text-gradient">one panel.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
              Fason runs on your machine: a web panel for every connected device, a signed client APK
              built in your browser, and your data in a local SQLite file. Nothing touches someone
              else's cloud.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {isAuthenticated ? (
                <Button size="lg" onClick={() => navigate('/')}>
                  <LayoutDashboard className="h-4 w-4" /> Open dashboard
                </Button>
              ) : (
                <>
                  <Button size="lg" onClick={() => navigate('/login')}>
                    Sign in <ArrowRight className="h-4 w-4" />
                  </Button>
                  {allowRegistration && (
                    <Button size="lg" variant="outline" onClick={() => navigate('/register')}>
                      Create account
                    </Button>
                  )}
                </>
              )}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Node.js 24 · Built-in SQLite · MIT licensed</p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">What's inside</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              No plugins, no cloud, no extra services to run.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="rounded-xl border border-hairline bg-card p-5 shadow-elevation-1 transition-colors hover:border-primary/40"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                  <f.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-sm font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Under the hood:</span> one Node.js process serves the
            API, the dashboard and Socket.IO on the same port, with SQLite through node:sqlite and Drizzle.
            Commands and responses are JSON envelopes queued per device, so a dropped connection loses nothing.
            Camera, mic and screen streams travel as binary frames with sequence numbers and CRC32 checks, and
            large uploads take the HTTP path straight to disk, keyed by SHA-256.
          </p>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Running in three steps</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              No JDK, no build agents, no external database. One command to start.
            </p>
          </div>
          <div className="mx-auto mt-10 max-w-3xl">
            <div className="overflow-hidden rounded-xl border border-hairline bg-card shadow-elevation-1">
              <div className="flex items-center gap-2 border-b border-hairline bg-muted/40 px-4 py-2.5 text-[11px] font-medium text-muted-foreground">
                <Terminal className="h-3.5 w-3.5" /> Docker
              </div>
              <pre className="overflow-x-auto bg-inset/50 p-4 font-mono text-xs leading-relaxed text-foreground/80 sm:text-[13px]">
                <code>
                  docker run -d --name fasonrat -p 32766:32766 \<br />
                  {'  '}-v fasonrat-data:/app/backend/data \<br />
                  {'  '}fahimahamed/fasonrat:latest
                </code>
              </pre>
            </div>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="rounded-xl border border-hairline bg-card p-5 shadow-elevation-1">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {i + 1}
                </span>
                <h3 className="mt-3 text-sm font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6">
          <div className="rounded-2xl border border-hairline bg-card p-10 text-center shadow-elevation-2 sm:p-12">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ready when you are.</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              {isAuthenticated
                ? 'Your panel is one click away.'
                : 'Deploy the panel, build the client, connect your first device.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {isAuthenticated ? (
                <Button size="lg" onClick={() => navigate('/')}>
                  <LayoutDashboard className="h-4 w-4" /> Open dashboard
                </Button>
              ) : (
                <>
                  <Button size="lg" onClick={() => navigate('/login')}>
                    Sign in <ArrowRight className="h-4 w-4" />
                  </Button>
                  {allowRegistration && (
                    <Button size="lg" variant="outline" onClick={() => navigate('/register')}>
                      Create account
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-card/40">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <div className="text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Fason · v4.1.0</p>
              <p>Modern Android Remote Management Suite</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span>MIT licensed</span>
            <span>By Fahim Ahamed</span>
            <a
              href="https://github.com/fahimahamed1/FasonRat"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              GitHub
            </a>
            <a
              href="https://t.me/fasonrat"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              Telegram channel
            </a>
            <a
              href="https://t.me/fahimahamed4"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
