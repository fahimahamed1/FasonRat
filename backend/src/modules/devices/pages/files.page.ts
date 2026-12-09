import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export const files: PageHandler = (id, client) => {
  const fileError = getState<{ error?: string }>(id, 'file_error');
  return {
    list: getState<unknown[]>(id, 'files') ?? [],
    path: client.currentPath,
    root: getState<string>(id, 'files_root') ?? null,
    error: fileError?.error ?? null,
  };
};
