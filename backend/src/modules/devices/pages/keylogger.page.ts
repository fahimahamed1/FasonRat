import { listKeystrokes } from '../keystroke-repository.js';
import { getState } from '../client-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const keylogger: PageHandler = (id, _client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listKeystrokes(id, paging?.limit, paging?.offset);
  return {
    ...pagedResult(items, total, paging),
    status: getState<unknown>(id, 'keylogger_status') ?? null,
  };
};
