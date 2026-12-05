import { useState, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './sidebar';
import Header from './header';
import MobileNav from './mobile-nav';
import { DeviceMobileNav } from '@/components/device/DeviceMobileNav';
import { useDevicesStore } from '@/models/devices/store';
import { useAuthStore } from '@/store/auth';
import { initAdminSocket, disconnectAdminSocket } from '@/lib/socket-client';
import { Toaster } from '@/components/ui/toast';
import { toast } from '@/components/ui/toast-store';
import { CommandPalette } from '@/components/CommandPalette';
import { usePrefetchRoutes } from '@/hooks/usePrefetchRoutes';
import { routePageName } from '@/app/route-titles';

function isDeviceRoute(pathname: string): boolean {
  return pathname.startsWith('/device/');
}

export default function AppLayout() {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const fetchDashboard = useDevicesStore((s) => s.fetchDashboard);
  const onDeviceRoute = isDeviceRoute(location.pathname);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const stored = localStorage.getItem('fason-sidebar-collapsed');
    if (stored === 'true') setCollapsed(true);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem('fason-sidebar-collapsed', String(next));
      return next;
    });
  };

  const fetchDashboardRef = useRef(fetchDashboard);
  useEffect(() => {
    fetchDashboardRef.current = fetchDashboard;
  });

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleDeviceChange = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchDashboardRef.current();
      }, 2000);
    };
    initAdminSocket(handleDeviceChange);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      disconnectAdminSocket();
    };
  }, []);

  usePrefetchRoutes([
    () => import('@/models/devices/pages/Devices'),
    () => import('@/models/builder/pages/Builder'),
    () => import('@/models/settings/pages/Settings'),
    () => import('@/models/logs/pages/Logs'),
    () => import('@/models/users/pages/Users'),
  ]);

  useEffect(() => {
    const onSubscriptionRequired = () => {
      toast.info('Subscription required', 'Your trial or subscription has ended. Subscribe from the Plan page.');
      navigate('/plan', { replace: true });
    };
    window.addEventListener('subscription:required', onSubscriptionRequired);
    return () => window.removeEventListener('subscription:required', onSubscriptionRequired);
  }, [navigate]);

  const checkAuth = useAuthStore((s) => s.checkAuth);
  useEffect(() => {
    const onSettingsChanged = () => {
      checkAuth();
    };
    window.addEventListener('subscription:settings-changed', onSettingsChanged);
    return () => window.removeEventListener('subscription:settings-changed', onSettingsChanged);
  }, [checkAuth]);

  const announcement = routePageName(location.pathname);

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-background">
      {}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-md focus:border focus:border-hairline focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-elevation-3"
      >
        Skip to main content
      </a>

      {}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {!onDeviceRoute && <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header
          onMobileMenuOpen={() => setMobileOpen(true)}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          hideCollapse={onDeviceRoute}
        />

        {onDeviceRoute ? (
          <div className="flex flex-1 overflow-hidden">
            <Outlet />
          </div>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            aria-label="Main content"
            className="flex-1 overflow-y-auto overflow-x-hidden outline-none focus-visible:ring-0"
          >
            <div className="mx-auto w-full max-w-[1600px] animate-in p-4 md:p-6 lg:p-8">
              <Outlet />
            </div>
          </main>
        )}
      </div>

      {onDeviceRoute ? (
        <DeviceMobileNav open={mobileOpen} onClose={() => setMobileOpen(false)} />
      ) : (
        <MobileNav open={mobileOpen} onClose={() => setMobileOpen(false)} />
      )}
      <Toaster />
      <CommandPalette />
    </div>
  );
}
