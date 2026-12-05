import { listLocations } from '../location-repository.js';
import { parsePaging, pagedResult, type PageHandler } from './_shared.js';

export const gps: PageHandler = (id, client, query) => {
  const paging = parsePaging(query);
  const { items, total } = listLocations(id, paging?.limit, paging?.offset);
  const rawInterval = client?.gpsInterval;
  const interval =
    typeof rawInterval === 'number' && Number.isFinite(rawInterval) && rawInterval >= 0 ? rawInterval : 0;
  return {
    ...pagedResult(items, total, paging),
    interval,
  };
};
