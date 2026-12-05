import { type PageHandler } from './_shared.js';

export const fason: PageHandler = (id, client) => {
  return {
    hidden: client.fasonHidden,
  };
};
