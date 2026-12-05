import api from '@/lib/api-client';

export const clientsApi = {
  getAll: () => api.get('/clients'),
  getOne: (id: string) => api.get(`/client/${id}`),
  getPage: (id: string, page: string, signal?: AbortSignal) => api.get(`/client/${id}/${page}`, { signal }),
  getPagePaginated: (id: string, page: string, limit: number, offset: number, signal?: AbortSignal) =>
    api.get(`/client/${id}/${page}`, { params: { limit, offset }, signal }),
  clearPage: (id: string, page: string) => api.delete(`/client/${id}/data/${page}`),
  deleteFile: (id: string, fileId: number) => api.delete(`/client/${id}/file/${fileId}`),
  clearFilesByType: (id: string, fileType: 'photo' | 'video' | 'recording' | 'download' | 'upload') =>
    api.delete(`/client/${id}/files/${fileType}`),
  delete: (id: string) => api.delete(`/client/${id}`),
  sendCommand: (id: string, type: string, action: string, params?: Record<string, unknown>) =>
    api.post(`/cmd/${id}/${type}/${action}`, params || {}),
  sendCommandWithId: (id: string, commandId: string, type: string, action: string, params?: Record<string, unknown>) =>
    api.post(`/cmd/${id}/${type}/${action}`, { ...(params || {}), commandId }),
  setGps: (id: string, interval: number) => api.post(`/gps/${id}/${interval}`),
  assign: (id: string, ownerId: string) => api.put(`/client/${id}/assign`, { ownerId }),
  unassign: (id: string) => api.put(`/client/${id}/unassign`),
};

export const filesApi = {
  downloadUrl: (type: 'photos' | 'videos' | 'recordings' | 'downloads' | 'uploads', clientId: string, fileId: number) =>
    `/api/files/${type}/${clientId}/${fileId}`,
  snapshot: (clientId: string, blob: Blob) => {
    const form = new FormData();
    form.append('file', blob, `snapshot_${Date.now()}.jpg`);
    return api.post(`/files/snapshot?clientId=${encodeURIComponent(clientId)}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};
