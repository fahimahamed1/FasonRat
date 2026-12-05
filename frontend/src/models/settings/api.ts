import api from '@/lib/api-client';

export const configApi = {
  get: () => api.get('/config'),
  set: (key: string, value: string) => api.post('/config', { key, value }),
  getDeviceSecret: () => api.get('/config/device-secret'),
  setDeviceSecret: (value: string) => api.post('/config/device-secret', { value }),
  regenerateDeviceSecret: () => api.post('/config/device-secret/regenerate'),
};
