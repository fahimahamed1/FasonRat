import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';
import { formatClient } from '../device-formatter.js';

export const info: PageHandler = (id, client) => ({
  client: formatClient(client),
  deviceInfo: getState<unknown>(id, 'info') ?? null,
});
