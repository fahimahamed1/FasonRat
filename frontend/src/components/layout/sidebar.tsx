import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { getNavItems } from '@/config/navigation';
import { LogOut, ShieldCheck, Shield, PanelLeftClose, PanelLeft } from 'lucide-react';
import { cn } from '@/shared/utils';
import { APP_VERSION } from '@/config/version';
import type { UserRole } from '@/shared/types';
import { UpdateChecker } from '@/models/update/components/UpdateChecker';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const RoleBadge = ({ role }: { role: UserRole }) => {
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-primary">
        <ShieldCheck className="h-3 w-3" /> Admin
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
      <Shield className="h-3 w-3" /> User
    </span>
  );
};

export default function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const { user, logout, hasPermission } = useAuthStore();
  const subscriptionEnabled = user?.subscriptionEnabled === true;
  const navigate = useNavigate();
  const role = user?.role || 'user';
  const navItems = getNavItems(hasPermission, subscriptionEnabled, user?.role);

  const handleLogout = async () => {
    await logout();
    navigate('/home');
  };

  const initial = user?.username?.[0]?.toUpperCase() || 'U';

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'hidden lg:flex lg:shrink-0 h-full flex-col border-r border-hairline bg-sidebar transition-[width] duration-300 ease-out',
        collapsed ? 'w-[64px]' : 'w-[244px]',
      )}
    >
      {}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-hairline',
          collapsed ? 'justify-center px-2' : 'gap-2.5 px-4',
        )}
      >
        <div className="relative h-7 w-7 shrink-0">
          <div className="absolute inset-0 rounded-md bg-primary/25 blur-md" />
          <img src="/favicon.svg" alt="Fason" className="relative h-7 w-7 shrink-0" />
        </div>
        {!collapsed && (
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold leading-tight tracking-tight text-sidebar-foreground">Fason</span>
            <span className="font-mono text-[10px] leading-tight text-sidebar-muted-foreground">{APP_VERSION}</span>
          </div>
        )}
      </div>

      {}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin p-2">
        {!collapsed && (
          <p className="px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted-foreground">
            Main
          </p>
        )}
        <div className="space-y-0.5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={collapsed ? item.label : undefined}
              aria-label={item.label}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center rounded-md text-sm font-medium transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                  collapsed ? 'mx-auto h-10 w-10 justify-center' : 'gap-2.5 px-2.5 py-2',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:translate-x-0.5',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  )}
                  <item.icon
                    className={cn(
                      'shrink-0 transition-transform duration-200 group-hover:scale-110',
                      collapsed ? 'h-4.5 w-4.5' : 'h-4 w-4',
                    )}
                    aria-hidden="true"
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      {}
      <div className="shrink-0 border-t border-hairline p-2">
        <button
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? (
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
          {!collapsed && <span>Collapse</span>}
        </button>

        {}
        <UpdateChecker collapsed={collapsed} />

        <div
          className={cn(
            'mt-2 flex items-center gap-2.5 rounded-md p-2 transition-colors hover:bg-sidebar-accent/50',
            collapsed && 'justify-center',
          )}
        >
          <div className="relative shrink-0" aria-hidden="true">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
              {initial}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-success" />
          </div>
          {!collapsed && (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-1">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-sidebar-foreground">{user?.username || 'User'}</p>
                <RoleBadge role={role} />
              </div>
              <button
                onClick={handleLogout}
                data-tooltip="Sign out"
                data-tooltip-pos="bottom"
                aria-label="Sign out"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sidebar-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
