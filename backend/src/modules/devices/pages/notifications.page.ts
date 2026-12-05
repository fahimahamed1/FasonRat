import { listNotifications } from '../notification-repository.js';
import { getState } from '../client-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const notifications: PageHandler = (id, _client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listNotifications(id, paging?.limit, paging?.offset);
  return {
    ...pagedResult(items, total, paging),
    status: getState<unknown>(id, 'notification_status') ?? null,
  };
};
