import { getState } from '../client-repository.js';
import { getAppIconFileIds } from '../file-repository.js';
import type { PageHandler } from './_shared.js';

export const apps: PageHandler = (id) => ({
  list: getState<unknown[]>(id, 'apps') ?? [],
  icons: getAppIconFileIds(id),
});
