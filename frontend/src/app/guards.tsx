import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import axios from 'axios';
import { useAuthStore } from '@/store/auth';
import type { Permission } from '@/shared/types';
import { LoadingSpinner } from './providers';

export function AuthInitializer({ children }: { children: React.ReactNode }) {
  const { isChecking, checkAuth } = useAuthStore();

  const hasRun = useRef(false);
  const [setupNeeded, setSetupNeeded] = useState<boolean | null>(null);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    let cancelled = false;
    axios
      .get('/api/setup/status')
      .then((res) => {
        if (cancelled) return;
        if (res.data?.data?.complete === false) {
          setSetupNeeded(true);
        } else {
          setSetupNeeded(false);
          checkAuth();
        }
      })
      .catch(() => {
        if (cancelled) return;
        setSetupNeeded(false);
        checkAuth();
      });
    return () => {
      cancelled = true;
    };
  }, [checkAuth]);

  if (setupNeeded === null) return <LoadingSpinner />;
  if (setupNeeded) return <Navigate to="/setup" replace />;
  if (isChecking) return <LoadingSpinner />;
  return <>{children}</>;
}

export function SetupRoute({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<boolean | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    axios
      .get('/api/setup/status', { signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setStatus(res.data?.data?.complete ?? false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setStatus(false);
      });
    return () => ctrl.abort();
  }, []);

  if (status === null) return <LoadingSpinner />;
  if (status) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isChecking } = useAuthStore();
  if (isChecking) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/home" replace />;
  return <>{children}</>;
}

export function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isChecking } = useAuthStore();
  if (isChecking) return <LoadingSpinner />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function PermissionRoute({ permission, children }: { permission: Permission; children: React.ReactNode }) {
  const { isAuthenticated, isChecking, hasPermission } = useAuthStore();
  if (isChecking) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!hasPermission(permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function UserRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isChecking, user } = useAuthStore();
  if (isChecking) return <LoadingSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'admin') return <Navigate to="/" replace />;
  return <>{children}</>;
}
