import { getState } from '../client-repository.js';
import { getClientFiles } from '../file-repository.js';
import type { PageHandler } from './_shared.js';

export const mic: PageHandler = (id) => ({
  list: getClientFiles(id, 'recording'),
  status: getState<unknown>(id, 'mic_status') ?? null,
});
