import { listUnlockEvents } from '../unlock-repository.js';
import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export const unlock: PageHandler = (id, _client, _query) => {
  const { items } = listUnlockEvents(id);
  return {
    status: getState<unknown>(id, 'unlock_status') ?? null,
    history: items,
  };
};
