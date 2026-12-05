import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth-token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const AUTH_WHITELIST = ['/auth/login', '/auth/logout', '/auth/me', '/auth/register', '/auth/register/status'];
let unauthorizedDispatched = false;
let subscriptionRequiredDispatched = false;

function dispatchUnauthorizedOnce(): void {
  if (unauthorizedDispatched) return;
  unauthorizedDispatched = true;
  localStorage.removeItem('auth-user');
  localStorage.removeItem('auth-token');
  window.dispatchEvent(new CustomEvent('auth:unauthorized'));

  setTimeout(() => {
    unauthorizedDispatched = false;
  }, 2000);
}

function dispatchSubscriptionRequiredOnce(): void {
  if (subscriptionRequiredDispatched) return;
  subscriptionRequiredDispatched = true;
  window.dispatchEvent(new CustomEvent('subscription:required'));
  setTimeout(() => {
    subscriptionRequiredDispatched = false;
  }, 5000);
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = (error.config?.url || '').split('?')[0];
      const isAuthEndpoint = AUTH_WHITELIST.some((ep) => url === ep);
      if (!isAuthEndpoint) {
        dispatchUnauthorizedOnce();
      }
    }
    if (error.response?.status === 403 && error.response?.data?.code === 'SUBSCRIPTION_REQUIRED') {
      dispatchSubscriptionRequiredOnce();
    }
    return Promise.reject(error);
  },
);

export default api;

export async function fetchAuthBlob(url: string): Promise<Blob | null> {
  const token = localStorage.getItem('auth-token');
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status === 401) {
        const isAuthEndpoint = url.includes('/api/auth/') || url.includes('/api/setup/');
        if (!isAuthEndpoint) {
          dispatchUnauthorizedOnce();
        }
        return null;
      }
      if (!res.ok) {
        if (attempt === 0) continue;
        return null;
      }
      return await res.blob();
    } catch {
      if (attempt === 0) continue;
      return null;
    }
  }
  return null;
}

export async function fetchAuthObjectURL(url: string): Promise<string | null> {
  const blob = await fetchAuthBlob(url);
  return blob ? URL.createObjectURL(blob) : null;
}
