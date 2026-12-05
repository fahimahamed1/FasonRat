import api from '@/lib/api-client';
import type { AuthUser } from '@/shared/types';
import axios from 'axios';

export interface LoginResponseData {
  id: string;
  token: string;
  username: string;
  email: string;
  role: string;
  permissions: AuthUser['permissions'];
}

export const authApi = {
  login: (username: string, password: string) => api.post('/auth/login', { username, password }),
  register: (username: string, email: string, password: string) =>
    api.post('/auth/register', { username, email, password }),
  registerStatus: () => api.get('/auth/register/status'),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
  updateProfile: (data: { username?: string; email?: string }) => api.post('/auth/update-profile', data),
  sessions: () => api.get('/auth/sessions'),
  revokeSession: (id: string) => api.delete(`/auth/sessions/${id}`),
};

export const setupApi = {
  getStatus: () => axios.get('/api/setup/status'),
  complete: (data: {
    admin: { username: string; email: string; password: string };
    deviceSecret?: string;
    generateDeviceSecret?: boolean;
  }) => axios.post('/api/setup/complete', data),
};
