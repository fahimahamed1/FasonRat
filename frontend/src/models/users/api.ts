import api from '@/lib/api-client';

export const usersApi = {
  getAll: () => api.get('/users'),
  create: (data: {
    username: string;
    email: string;
    password: string;
    role: string;
    permissions?: string[];
    validityDays?: number;
  }) => api.post('/users', data),
  update: (id: string, data: { username?: string; email?: string; role?: string; permissions?: string[]; validityDays?: number | null }) =>
    api.put(`/users/${id}`, data),
  updatePermissions: (id: string, permissions: string[]) => api.put(`/users/${id}/permissions`, { permissions }),
  getPermissionsSchema: () => api.get('/users/permissions-schema'),
  resetPassword: (id: string, password: string) => api.put(`/users/${id}/password`, { password }),
  regenerateSecret: (id: string) => api.post(`/users/${id}/regenerate-secret`),
  getUserSecret: (id: string) => api.get(`/users/${id}/secret`),
  setUserSecret: (id: string, value: string) => api.post(`/users/${id}/secret`, { value }),
  delete: (id: string) => api.delete(`/users/${id}`),
  getUserSubscription: (id: string) => api.get(`/subscription/users/${id}`),
  grantSubscriptionDays: (id: string, days: number) => api.post(`/subscription/users/${id}/grant`, { days }),
  revokeSubscription: (id: string) => api.post(`/subscription/users/${id}/revoke`),
  resetUserTrial: (id: string) => api.post(`/subscription/users/${id}/trial-reset`),
  setUserExemption: (id: string, exempt: boolean) => api.put(`/subscription/users/${id}/exempt`, { exempt }),
};
