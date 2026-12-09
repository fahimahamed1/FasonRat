import { type PageHandler } from './_shared.js';

export const visibility: PageHandler = (id, client) => {
  return {
    hidden: client.visibilityHidden,
  };
};
