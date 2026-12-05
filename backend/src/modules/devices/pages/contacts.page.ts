import { listContacts } from '../contact-repository.js';
import type { PageHandler } from './_shared.js';

export const contacts: PageHandler = (id) => {
  const { items } = listContacts(id);
  return { list: items };
};
