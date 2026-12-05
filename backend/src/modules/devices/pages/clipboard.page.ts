import { listClipboardEvents } from '../clipboard-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const clipboard: PageHandler = (id, _client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listClipboardEvents(id, paging?.limit, paging?.offset);
  return pagedResult(items, total, paging);
};
