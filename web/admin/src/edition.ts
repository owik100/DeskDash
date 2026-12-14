import type { Edition } from './edition-types';

/** The panel the server ships: requests and the hub go to the server it came from. */
export const edition: Edition = {
  send: (path, init) => fetch(path, init),
  embedUrl: '/preview/embed',
};
