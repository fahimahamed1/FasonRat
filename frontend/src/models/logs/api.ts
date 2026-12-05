import api from '@/lib/api-client';

export const logsApi = {
  getLogs: (params?: { type?: string; category?: string; search?: string; limit?: number }, signal?: AbortSignal) =>
    api.get('/logs', { params, signal }),
  getStats: () => api.get('/logs/stats'),
  clear: () => api.post('/logs/clear'),
};
