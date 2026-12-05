import api from '@/lib/api-client';
import type { BuildProgress, ServerUrlInfo } from './types';

export const builderApi = {
  getServerUrl: () => api.get<{ success: true; data: ServerUrlInfo }>('/builder/server-url'),

  build: (formData: FormData, signal?: AbortSignal) =>
    api.post<{ success: true; message: string } | { success: false; error: string }>('/builder/build', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 600000,
      signal,
    }),

  getStatus: (signal?: AbortSignal) =>
    api.get<{ success: true; data: BuildProgress | null }>('/builder/status', { signal }),

  downloadApk: (onProgress?: (e: { loaded: number; total?: number }) => void) =>
    api.get<Blob>('/builder/download', {
      responseType: 'blob',
      timeout: 300000,
      onDownloadProgress: onProgress,
    }),
};
