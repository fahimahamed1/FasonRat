import { listCalls } from '../call-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const calls: PageHandler = (id, _client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listCalls(id, paging?.limit, paging?.offset);
  return pagedResult(items, total, paging);
};
