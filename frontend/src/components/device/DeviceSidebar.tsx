import { NavLink } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { getDeviceTabGroups } from '@/config/navigation';
import { APP_VERSION } from '@/config/version';
import type { ClientDevice } from '@/shared/types';
import { Badge } from '@/components/ui/badge';
import { Smartphone, Copy, Check, AlertCircle } from 'lucide-react';
import { cn, getCountryFlag } from '@/shared/utils';
import { useState } from 'react';

interface DeviceSidebarProps {
  client: ClientDevice | null;
  deviceId: string;
  online: boolean;
}

export function DeviceSidebar({ client, deviceId, online }: DeviceSidebarProps) {
  const { hasPermission } = useAuthStore();
  const groups = getDeviceTabGroups(hasPermission);
  const [copied, setCopied] = useState(false);

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <aside
      aria-label="Device navigation"
      className="hidden w-[256px] shrink-0 flex-col border-r border-hairline bg-sidebar lg:flex"
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-hairline px-4">
        <div className="relative h-7 w-7 shrink-0">
          <div className="absolute inset-0 rounded-md bg-primary/20 blur-md" />
          <img src="/favicon.svg" alt="Fason" className="relative h-7 w-7 shrink-0" />
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold leading-tight tracking-tight text-sidebar-foreground">Fason</span>
          <span className="font-mono text-[10px] leading-tight text-sidebar-muted-foreground">{APP_VERSION}</span>
        </div>
      </div>

      <div className="shrink-0 border-b border-hairline p-3">
        <div className="flex items-start gap-3">
          <div className="relative h-11 w-11 shrink-0">
            <div className="absolute inset-0 rounded-lg bg-primary/15 blur-md" />
            <div className="relative flex h-11 w-11 items-center justify-center rounded-lg border border-hairline bg-card">
              <Smartphone className="h-5 w-5 text-primary" />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar',
                  online ? 'bg-success' : 'bg-muted-foreground/50',
                )}
              />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{client?.deviceModel || 'Unknown Device'}</p>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {client?.deviceBrand || 'Unknown'}
              {client?.deviceVersion ? ` · Android ${client.deviceVersion}` : ''}
            </p>
            <div className="mt-1.5">
              {online ? (
                <Badge variant="success" dot className="text-[10px]">
                  Online
                </Badge>
              ) : (
                <Badge variant="offline" dot className="text-[10px]">
                  Offline
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3 space-y-1 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0">{getCountryFlag(client?.country ?? null)}</span>
            <span className="truncate">{client?.city || client?.country || 'Unknown location'}</span>
          </div>
          {client?.ip && (
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 font-mono text-muted-foreground/50">IP</span>
              <span className="truncate font-mono text-foreground/80">{client.ip}</span>
            </div>
          )}
          <button
            onClick={copyId}
            className="flex w-full items-center gap-1.5 hover:text-foreground transition-colors"
            title={deviceId}
          >
            <span className="shrink-0 font-mono text-muted-foreground/50">ID</span>
            <span className="truncate font-mono text-foreground/80">{deviceId.substring(0, 16)}...</span>
            {copied ? (
              <Check className="h-3 w-3 shrink-0 text-success" />
            ) : (
              <Copy className="h-3 w-3 shrink-0 opacity-60" />
            )}
          </button>
        </div>

        {!online && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-md border border-warning/20 bg-warning/10 px-2 py-1.5 text-[10px] text-warning">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>Device offline</span>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin p-2">
        {groups.map((group) => (
          <div key={group.label} className="mb-1">
            <p className="px-2.5 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted-foreground">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.tabs.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={`/device/${deviceId}/${tab.to}`}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-all duration-150 ease-out',
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:translate-x-0.5',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary" />
                      )}
                      <tab.icon className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                      <span className="truncate">{tab.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
