import { useEffect } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { ErrorBoundary } from './providers';
import { AppRoutes } from './router';
import { RouteTitleSync } from './RouteTitleSync';

function AuthEventListener() {
  const navigate = useNavigate();
  const { logout } = useAuthStore();
  useEffect(() => {
    const handler = async () => {
      await logout();
      navigate('/login', { replace: true });
    };
    window.addEventListener('auth:unauthorized', handler);
    return () => window.removeEventListener('auth:unauthorized', handler);
  }, [logout, navigate]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthEventListener />
        {}
        <RouteTitleSync />
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
