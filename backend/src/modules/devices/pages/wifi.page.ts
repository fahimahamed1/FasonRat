import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export const wifi: PageHandler = (id) => {
  const wifiError = getState<{ error?: string }>(id, 'wifi_error');
  return {
    list: getState<unknown[]>(id, 'wifi') ?? [],
    error: wifiError?.error ?? null,
  };
};
