import { NavLink, useParams } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { getDeviceTabGroups } from '@/config/navigation';
import { APP_VERSION } from '@/config/version';
import { X } from 'lucide-react';
import { cn } from '@/shared/utils';
import { useScrollLock } from '@/hooks/useScrollLock';

interface DeviceMobileNavProps {
  open: boolean;
  onClose: () => void;
}

export function DeviceMobileNav({ open, onClose }: DeviceMobileNavProps) {
  const { hasPermission } = useAuthStore();
  const { id } = useParams<{ id: string }>();
  const groups = getDeviceTabGroups(hasPermission);

  useScrollLock(open);

  if (!open) return null;

  const handleNavClick = () => {
    onClose();
  };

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
        aria-label="Device navigation menu"
        className="fixed inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-hairline bg-sidebar shadow-elevation-4 animate-slide-in-right safe-top safe-bottom safe-left"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-4">
          <div className="flex items-center gap-2.5">
            <div className="relative h-7 w-7 shrink-0">
              <div className="absolute inset-0 rounded-md bg-primary/20 blur-md" />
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

        <nav className="flex-1 overflow-y-auto overflow-x-hidden p-2 scrollbar-thin">
          {groups.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="px-2.5 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted-foreground">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.tabs.map((tab) => (
                  <NavLink
                    key={tab.to}
                    to={`/device/${id}/${tab.to}`}
                    end={tab.to === 'info'}
                    onClick={handleNavClick}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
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
                        <tab.icon className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                        {tab.label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}
