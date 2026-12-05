import api from '@/lib/api-client';

export const filesApi = {
  pushToDevice: (
    clientId: string,
    dstPath: string,
    file: File,
    onProgress?: (progressEvent: { loaded: number; total?: number }) => void,
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post(
      `/files/push?clientId=${encodeURIComponent(clientId)}&dst=${encodeURIComponent(dstPath)}&size=${file.size}`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 600000,
        onUploadProgress: onProgress,
      },
    );
  },
};
