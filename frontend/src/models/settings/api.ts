import api from '@/lib/api-client';
import type { Permission } from '@/shared/types';

export const configApi = {
  get: () => api.get('/config'),
  set: (key: string, value: string) => api.post('/config', { key, value }),
  getDeviceSecret: () => api.get('/config/device-secret'),
  setDeviceSecret: (value: string) => api.post('/config/device-secret', { value }),
  regenerateDeviceSecret: () => api.post('/config/device-secret/regenerate'),
};

export const defaultPermissionsApi = {
  get: () => api.get<{ success: boolean; data: { permissions: Permission[] } }>('/users/default-permissions'),
  set: (permissions: Permission[]) =>
    api.put<{ success: boolean; data: { permissions: Permission[] } }>('/users/default-permissions', { permissions }),
};

export interface TelegramStatus {
  enabled: boolean;
  connected: boolean;
  botUsername: string | null;
  lastError: string | null;
  lastPollAt: string | null;
  linkedUsers: number;
  tokenSet: boolean;
  sessionDays: number;
}

export interface TelegramLink {
  id: string;
  chatId: string;
  telegramUsername: string | null;
  pushEnabled: boolean;
  linkedAt: string;
  sessionExpiresAt: string;
}

export const telegramApi = {
  status: () => api.get<{ success: boolean; data: TelegramStatus }>('/telegram/status'),
  token: () => api.get<{ success: boolean; data: { token: string } }>('/telegram/token'),
  myLinks: () => api.get<{ success: boolean; data: { links: TelegramLink[] } }>('/telegram/links'),
  allLinks: () => api.get<{ success: boolean; data: { links: TelegramLink[] } }>('/telegram/links/all'),
  unlink: (id: string) => api.post<{ success: boolean; data: { removed: boolean } }>('/telegram/unlink', { id }),
  setPush: (enabled: boolean) => api.post<{ success: boolean; data: { ok: boolean } }>('/telegram/push', { enabled }),
};
