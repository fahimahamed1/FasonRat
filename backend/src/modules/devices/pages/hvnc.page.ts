import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export const hvnc: PageHandler = (id) => ({
  status: getState<unknown>(id, 'hvnc_status') ?? null,
});
