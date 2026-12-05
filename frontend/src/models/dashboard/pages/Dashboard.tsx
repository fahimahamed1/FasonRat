import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDevicesStore } from '@/models/devices/store';
import { useAuthStore } from '@/store/auth';
import { useVisiblePolling } from '@/hooks/useVisiblePolling';
import { getQuickActions } from '@/config/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Stat } from '@/components/ui/stat';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/models/devices/components/shared';
import TransportHealthCard from '../components/TransportHealthCard';
import {
  Wifi,
  WifiOff,
  Clock,
  RefreshCw,
  Activity,
  Smartphone,
  ArrowRight,
  ShieldCheck,
  UserCog,
  Zap,
  Server,
} from 'lucide-react';
import { formatTime } from '@/shared/utils';

export default function DashboardPage() {
  const { stats, onlineClients, offlineClients, isLoading, error, fetchDashboard } = useDevicesStore();
  const { user, hasPermission } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useVisiblePolling(() => fetchDashboard(true), 30000, [fetchDashboard]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const onlinePct = stats && stats.totalClients > 0 ? Math.round((stats.onlineClients / stats.totalClients) * 100) : 0;

  const quickActions = getQuickActions(hasPermission);
  const recentDevices = [...onlineClients, ...offlineClients].slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {getGreeting()}, <span className="text-gradient">{user?.username || 'Admin'}</span>
          </h1>
          <p className="text-sm text-muted-foreground">Your devices and system status at a glance.</p>
        </div>
        <Button
          onClick={() => fetchDashboard()}
          variant="outline"
          disabled={isLoading}
          loading={isLoading}
          className="self-start"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {error && <ErrorAlert message={error} onRetry={() => fetchDashboard()} />}

      {!stats && isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 stagger">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-7 w-20" />
                  <Skeleton className="h-2.5 w-12" />
                </div>
                <Skeleton className="h-9 w-9 rounded-lg" />
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 stagger">
            <Stat
              label="Total Devices"
              value={stats?.totalClients ?? 0}
              icon={Smartphone}
              accent="default"
              hint={stats ? `${stats.onlineClients} online` : undefined}
            />
            <Stat
              label="Online"
              value={stats?.onlineClients ?? 0}
              icon={Wifi}
              accent="success"
              hint={stats && stats.totalClients > 0 ? `${onlinePct}% of fleet` : undefined}
            />
            <Stat label="Offline" value={stats?.offlineClients ?? 0} icon={WifiOff} accent="warning" />
            <Stat label="Uptime" value={stats ? formatTime(stats.uptime) : '0m'} icon={Clock} accent="default" />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total Users" value={stats?.totalUsers ?? 0} icon={UserCog} accent="default" />
            <Stat label="Admins" value={stats?.totalAdmins ?? 0} icon={ShieldCheck} accent="default" />
            <Stat
              label="Memory"
              value={stats?.memoryUsage != null ? `${stats.memoryUsage} MB` : 'N/A'}
              icon={Server}
              accent="default"
            />
            <Stat label="Connections" value={stats?.onlineClients ?? 0} icon={Zap} accent="live" />
          </div>
        </>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-success/10">
                  <Activity className="h-4 w-4 text-success" />
                </div>
                <div>
                  <p className="text-sm font-medium">System Status</p>
                  <p className="text-[11px] text-muted-foreground">Real-time server health</p>
                </div>
              </div>
              <Badge variant="success" dot>
                Operational
              </Badge>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Fleet Online</span>
                  <span className="font-medium tabular-nums">
                    {stats?.onlineClients ?? 0} / {stats?.totalClients ?? 0}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-success to-success/60 transition-[width] duration-500 ease-out"
                    style={{ width: `${onlinePct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
                <div className="rounded-md border border-hairline bg-inset/50 p-2.5 transition-colors hover:border-primary/30">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Active</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{stats?.onlineClients ?? 0}</p>
                </div>
                <div className="rounded-md border border-hairline bg-inset/50 p-2.5 transition-colors hover:border-primary/30">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Memory</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">
                    {stats?.memoryUsage != null ? `${stats.memoryUsage} MB` : 'N/A'}
                  </p>
                </div>
                <div className="col-span-2 rounded-md border border-hairline bg-inset/50 p-2.5 transition-colors hover:border-primary/30 sm:col-span-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Uptime</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{stats ? formatTime(stats.uptime) : '0m'}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <TransportHealthCard />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {hasPermission('device:view') && (
          <Card variant="interactive" className="lg:col-span-2" onClick={() => navigate('/devices')}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="relative h-12 w-12">
                    <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" />
                    <div className="relative flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                      <Smartphone className="h-6 w-6 text-primary" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">Manage Devices</h3>
                    <p className="text-sm text-muted-foreground">See and manage every device</p>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1" />
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Quick Actions
            </p>
            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((action) => (
                <Button
                  key={action.label}
                  variant="subtle"
                  size="sm"
                  onClick={() => navigate(action.to)}
                  className="justify-start"
                >
                  <action.icon className="h-3.5 w-3.5" />
                  {action.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {hasPermission('device:view') && recentDevices.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Recent Devices</p>
              <Button variant="ghost" size="xs" onClick={() => navigate('/devices')}>
                View all <ArrowRight className="h-3 w-3" />
              </Button>
            </div>
            <div className="space-y-1 stagger">
              {recentDevices.map((d) => (
                <button
                  key={d.id}
                  onClick={() => navigate(`/device/${d.id}/info`)}
                  aria-label={`Open ${d.deviceModel || 'device'}${d.deviceBrand ? ` ${d.deviceBrand}` : ''}`}
                  className="group flex w-full items-center gap-3 rounded-md p-2 text-left transition-all duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 hover:translate-x-0.5"
                >
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10"
                    aria-hidden="true"
                  >
                    <Smartphone className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.deviceModel || 'Unknown'}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {d.deviceBrand} · {d.ip}
                    </p>
                  </div>
                  {d.online ? (
                    <Badge variant="success" dot>
                      Online
                    </Badge>
                  ) : (
                    <Badge variant="offline" dot>
                      Offline
                    </Badge>
                  )}
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {hasPermission('device:view') && recentDevices.length === 0 && !isLoading && (
        <Card>
          <EmptyState
            icon={Smartphone}
            title="No devices yet"
            description="Build and install an APK to connect your first device."
            action={{ label: 'Open Builder', onClick: () => navigate('/builder') }}
            size="lg"
          />
        </Card>
      )}
    </div>
  );
}
