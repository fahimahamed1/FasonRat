import { useThemeStore } from '@/store/theme';
import { useAuthStore } from '@/store/auth';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Sun,
  Moon,
  Monitor,
  Check,
  LogOut,
  ShieldCheck,
  Shield,
  Menu,
  ChevronRight,
  PanelLeft,
  PanelLeftClose,
  Code2,
} from 'lucide-react';
import { cn } from '@/shared/utils';
import type { UserRole } from '@/shared/types';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { NotificationsBell } from './NotificationsBell';

const themeOptions = [
  { value: 'light' as const, label: 'Light', icon: Sun },
  { value: 'dark' as const, label: 'Dark', icon: Moon },
  { value: 'system' as const, label: 'System', icon: Monitor },
];

const routeLabels: Record<string, string> = {
  '/': 'Dashboard',
  '/devices': 'Devices',
  '/users': 'Users',
  '/builder': 'Builder',
  '/settings': 'Settings',
  '/logs': 'Logs',
  '/developer': 'Developer Info',
  '/plan': 'Plan',
  '/payments': 'Payments',
};

interface HeaderProps {
  onMobileMenuOpen: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  hideCollapse?: boolean;
}

export default function Header({ onMobileMenuOpen, collapsed, onToggleCollapse, hideCollapse = false }: HeaderProps) {
  const { theme, setTheme, resolvedTheme } = useThemeStore();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const role: UserRole = user?.role || 'user';
  const RoleIcon = role === 'admin' ? ShieldCheck : Shield;

  const handleLogout = async () => {
    await logout();
    navigate('/home');
  };

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun;
  const initial = user?.username?.[0]?.toUpperCase() || 'U';

  const pathParts = location.pathname.split('/').filter(Boolean);
  const breadcrumb =
    pathParts.length === 0
      ? [{ label: 'Dashboard', active: true }]
      : pathParts.map((p, i) => {
          if (i === 0 && p !== 'device') {
            const label = routeLabels[`/${p}`] || p.charAt(0).toUpperCase() + p.slice(1);
            return { label, active: i === pathParts.length - 1 };
          }
          if (p === 'device' && pathParts[i + 1]) {
            return { label: 'Device', active: false };
          }
          return { label: p.charAt(0).toUpperCase() + p.slice(1), active: i === pathParts.length - 1 };
        });

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-hairline bg-background/80 px-4 backdrop-blur-xl safe-top md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          onClick={onMobileMenuOpen}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card text-foreground transition-colors hover:bg-accent hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 lg:hidden active:scale-95"
          aria-label="Open menu"
        >
          <Menu className="h-4.5 w-4.5" aria-hidden="true" />
        </button>

        {!hideCollapse && (
          <button
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card text-foreground transition-colors hover:bg-accent hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <PanelLeft className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </button>
        )}

        <nav className="hidden min-w-0 items-center gap-1 text-sm sm:flex" aria-label="Breadcrumb">
          {breadcrumb.map((b, i) => (
            <span key={i} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" aria-hidden="true" />}
              <span
                className={cn(
                  'truncate transition-colors',
                  b.active ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
                aria-current={b.active ? 'page' : undefined}
              >
                {b.label}
              </span>
            </span>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-1.5">
        <div
          className="hidden items-center gap-1.5 rounded-full border border-hairline bg-card px-2.5 py-1 shadow-elevation-1 sm:flex"
          aria-label="Server status"
        >
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">Live</span>
        </div>

        <NotificationsBell />

        <DropdownMenu
          align="end"
          trigger={
            <button
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card text-foreground transition-colors hover:bg-accent hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95"
              aria-label="Toggle theme"
              aria-haspopup="menu"
            >
              <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          }
        >
          {themeOptions.map((option) => {
            const isActive = theme === option.value;
            return (
              <DropdownMenuItem
                key={option.value}
                icon={option.icon}
                onClick={() => setTheme(option.value)}
                className={cn(isActive ? 'text-foreground' : 'text-muted-foreground')}
                aria-current={isActive ? 'true' : undefined}
              >
                <span className="flex-1 text-left">{option.label}</span>
                {isActive && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenu>

        <DropdownMenu
          align="end"
          contentClassName="w-60 overflow-hidden p-0"
          trigger={
            <button
              className="inline-flex h-9 items-center gap-2 rounded-md border border-hairline bg-card pl-1 pr-2 text-foreground transition-colors hover:bg-accent hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95"
              aria-label="User menu"
              aria-haspopup="menu"
            >
              <div
                className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                aria-hidden="true"
              >
                {initial}
              </div>
              <span className="hidden max-w-[120px] truncate text-sm font-medium sm:inline">
                {user?.username || 'User'}
              </span>
            </button>
          }
        >
          <div className="border-b border-hairline p-3">
            <p className="text-sm font-medium">{user?.username || 'User'}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email || ''}</p>
            <div className="mt-1.5 flex items-center gap-1">
              <RoleIcon
                className={cn('h-3 w-3', role === 'admin' ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden="true"
              />
              <span className={cn('text-xs', role === 'admin' ? 'font-medium text-primary' : 'text-muted-foreground')}>
                {role === 'admin' ? 'Administrator' : 'User'}
              </span>
            </div>
          </div>
          <div className="p-1">
            <DropdownMenuItem icon={Code2} onClick={() => navigate('/developer')} className="text-muted-foreground">
              Developer Info
            </DropdownMenuItem>
            <DropdownMenuItem icon={LogOut} destructive onClick={handleLogout}>
              Sign Out
            </DropdownMenuItem>
          </div>
        </DropdownMenu>
      </div>
    </header>
  );
}
