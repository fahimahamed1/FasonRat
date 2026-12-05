import { getState } from '../client-repository.js';
import { getClientFiles, getPaginatedClientFiles } from '../file-repository.js';
import type { PageHandler } from './_shared.js';

export const camera: PageHandler = (id, client, query) => {
  const cameras = getState<unknown[]>(id, 'cameras') ?? [];
  const status = getState<unknown>(id, 'camera_status') ?? null;
  const rawLimit = parseInt(String(query?.limit ?? '0'), 10) || 0;
  const limit = Math.min(200, Math.max(0, rawLimit));
  const offset = Math.max(0, parseInt(String(query?.offset ?? '0'), 10) || 0);

  const photos =
    limit > 0
      ? getPaginatedClientFiles(id, 'photo', limit, offset)
      : (() => {
          const items = getClientFiles(id, 'photo');
          return { items, total: items.length };
        })();
  const videos =
    limit > 0
      ? getPaginatedClientFiles(id, 'video', limit, offset)
      : (() => {
          const items = getClientFiles(id, 'video');
          return { items, total: items.length };
        })();
  return {
    cameras,
    photos: (photos as { items: unknown[] }).items ?? photos,
    videos: (videos as { items: unknown[] }).items ?? videos,
    photosTotal: (photos as { total: number }).total ?? 0,
    videosTotal: (videos as { total: number }).total ?? 0,
    permission: cameras.length > 0 ? client.cameraPermission : null,
    status,
  };
};
