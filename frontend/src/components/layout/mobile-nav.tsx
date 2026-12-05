import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { getNavItems } from '@/config/navigation';
import { LogOut, X, ShieldCheck, Shield } from 'lucide-react';
import { cn } from '@/shared/utils';
import { APP_VERSION } from '@/config/version';
import type { UserRole } from '@/shared/types';
import { useScrollLock } from '@/hooks/useScrollLock';
import { UpdateChecker } from '@/models/update/components/UpdateChecker';

interface MobileNavProps {
  open: boolean;
  onClose: () => void;
}

export default function MobileNav({ open, onClose }: MobileNavProps) {
  const { user, logout, hasPermission } = useAuthStore();
  const subscriptionEnabled = user?.subscriptionEnabled === true;
  const navigate = useNavigate();
  const role = (user?.role || 'user') as UserRole;
  const navItems = getNavItems(hasPermission, subscriptionEnabled, user?.role);

  useScrollLock(open);

  if (!open) return null;

  const handleLogout = async () => {
    await logout();
    onClose();
    navigate('/home');
  };

  const handleNavClick = () => {
    onClose();
  };

  const initial = user?.username?.[0]?.toUpperCase() || 'U';
  const RoleIcon = role === 'admin' ? ShieldCheck : Shield;

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation menu"
        className="fixed inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-hairline bg-sidebar shadow-elevation-4 animate-slide-in-right safe-top safe-bottom safe-left"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-4">
          <div className="flex items-center gap-2.5">
            <div className="relative h-7 w-7 shrink-0">
              <div className="absolute inset-0 rounded-md bg-primary/25 blur-md" />
              <img src="/favicon.svg" alt="Fason" className="relative h-7 w-7 shrink-0" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold leading-tight tracking-tight text-sidebar-foreground">Fason</span>
              <span className="font-mono text-[10px] leading-tight text-sidebar-muted-foreground">{APP_VERSION}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-sidebar-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground active:scale-95"
            aria-label="Close menu"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 scrollbar-thin">
          <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted-foreground">
            Main
          </p>
          <div className="space-y-0.5">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={handleNavClick}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary/10 text-primary'
                      : 'text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary" />
                    )}
                    <item.icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>

        <div className="shrink-0 border-t border-hairline p-3">
          <UpdateChecker collapsed={false} />
          <div className="mt-2 flex items-center gap-2.5 rounded-md p-2">
            <div className="relative shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
                {initial}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-success" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-sidebar-foreground">{user?.username || 'User'}</p>
              <div className="flex items-center gap-1">
                <RoleIcon className={cn('h-3 w-3', role === 'admin' ? 'text-primary' : 'text-muted-foreground')} />
                <span
                  className={cn('text-[10px]', role === 'admin' ? 'font-medium text-primary' : 'text-muted-foreground')}
                >
                  {role === 'admin' ? 'Administrator' : 'User'}
                </span>
              </div>
            </div>
            <button
              onClick={handleLogout}
              data-tooltip="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sidebar-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-95"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
