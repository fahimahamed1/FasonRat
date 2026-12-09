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
