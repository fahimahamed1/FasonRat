import { listMessages } from '../message-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const sms: PageHandler = (id, _client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listMessages(id, paging?.limit, paging?.offset);
  return pagedResult(items, total, paging);
};
