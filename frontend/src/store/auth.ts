import { create } from 'zustand';
import { authApi } from '@/models/auth/api';
import { disconnectAdminSocket } from '@/lib/socket-client';
import { getErrorMessage } from '@/shared/utils';
import { clearMediaCache } from '@/hooks/useAuthMedia';
import { invalidatePageCache, invalidateDataCache } from '@/models/devices/hooks';
import type { AuthUser, UserRole, Permission } from '@/shared/types';
import { ALL_PERMISSIONS } from '@/shared/types';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isChecking: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  clearError: () => void;
  isAdmin: () => boolean;
  hasPermission: (permission: Permission) => boolean;
}

const VALID_ROLES: UserRole[] = ['admin', 'user'];

function isValidPermission(p: string): p is Permission {
  return ALL_PERMISSIONS.includes(p as Permission);
}

function safeParseUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem('auth-user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      localStorage.removeItem('auth-user');
      return null;
    }
    if (!parsed.username || typeof parsed.username !== 'string') {
      localStorage.removeItem('auth-user');
      return null;
    }
    if (!parsed.role || !VALID_ROLES.includes(parsed.role)) {
      localStorage.removeItem('auth-user');
      return null;
    }
    if (!Array.isArray(parsed.permissions)) {
      parsed.permissions = [];
    } else {
      parsed.permissions = parsed.permissions.filter(isValidPermission);
    }
    if (typeof parsed.id !== 'string' || !parsed.email) {
      localStorage.removeItem('auth-user');
      return null;
    }
    const cleanUser: AuthUser = {
      id: parsed.id,
      username: parsed.username,
      email: parsed.email,
      role: parsed.role,
      permissions: parsed.permissions,
      subscriptionEnabled: parsed.subscriptionEnabled === true,
    };
    return cleanUser;
  } catch {
    localStorage.removeItem('auth-user');
    return null;
  }
}

const initialUser = safeParseUser();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialUser,
  isAuthenticated: !!initialUser,
  isLoading: false,
  isChecking: true,
  error: null,

  login: async (username, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await authApi.login(username, password);
      if (res.data.success) {
        const data = res.data.data;

        if (data.token) {
          localStorage.setItem('auth-token', data.token);
        }
        const userData: AuthUser = {
          id: data.id,
          username: data.username,
          email: data.email,
          role: data.role,
          permissions: data.permissions,
          subscriptionEnabled: data.subscriptionEnabled === true,
        };
        localStorage.setItem('auth-user', JSON.stringify(userData));
        set({ user: userData, isAuthenticated: true, isLoading: false, isChecking: false });
        return true;
      }
      set({ error: res.data.error || 'Login failed', isLoading: false });
      return false;
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Login failed');
      set({ error: msg, isLoading: false });
      return false;
    }
  },

  register: async (username, email, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await authApi.register(username, email, password);
      if (res.data.success) {
        const data = res.data.data;

        if (data.token) {
          localStorage.setItem('auth-token', data.token);
        }
        const userData: AuthUser = {
          id: data.id,
          username: data.username,
          email: data.email,
          role: data.role,
          permissions: data.permissions,
          subscriptionEnabled: data.subscriptionEnabled === true,
        };
        localStorage.setItem('auth-user', JSON.stringify(userData));
        set({ user: userData, isAuthenticated: true, isLoading: false, isChecking: false });
        return true;
      }
      set({ error: res.data.error || 'Registration failed', isLoading: false });
      return false;
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Registration failed');
      set({ error: msg, isLoading: false });
      return false;
    }
  },

  logout: async () => {
    try {
      await authApi.logout();
    } catch {}
    disconnectAdminSocket();

    clearMediaCache();
    invalidatePageCache();
    invalidateDataCache();
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('fason:') || key.startsWith('fason-') || key === 'auth-user' || key === 'auth-token')
        ) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) localStorage.removeItem(key);
    } catch {
      localStorage.removeItem('auth-user');
      localStorage.removeItem('auth-token');
    }
    set({ user: null, isAuthenticated: false, isChecking: false });
  },

  checkAuth: async () => {
    set({ isChecking: true });
    try {
      const res = await authApi.me();
      if (res.data.success) {
        const data = res.data.data;
        const userData: AuthUser = {
          id: data.id,
          username: data.username,
          email: data.email,
          role: data.role,
          permissions: data.permissions,
          subscriptionEnabled: data.subscriptionEnabled === true,
        };
        localStorage.setItem('auth-user', JSON.stringify(userData));
        set({ user: userData, isAuthenticated: true, isChecking: false });
      } else {
        localStorage.removeItem('auth-user');
        localStorage.removeItem('auth-token');
        set({ user: null, isAuthenticated: false, isChecking: false });
      }
    } catch {
      localStorage.removeItem('auth-user');
      localStorage.removeItem('auth-token');
      set({ user: null, isAuthenticated: false, isChecking: false });
    }
  },

  clearError: () => set({ error: null }),

  isAdmin: () => {
    const user = get().user;
    return user?.role === 'admin';
  },

  hasPermission: (permission: Permission) => {
    const user = get().user;
    if (!user) return false;
    if (user.role === 'admin') return true;
    return user.permissions?.includes(permission) ?? false;
  },
}));
