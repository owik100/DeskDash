import { SimulatedServer, type Channel, type KeyValueStore } from './simulation.ts';

/** The channel every page of the web simulation (the panel, the phone frame, the editor's preview) talks on. */
const CHANNEL = 'deskdash-simulation';

let instance: SimulatedServer | undefined;

/**
 * The web simulation's server for this page: one per page, kept in localStorage and told about changes made in the
 * other pages by a BroadcastChannel. Without them (storage blocked, an old browser) it still works, in memory.
 */
export function browserServer(): SimulatedServer {
  if (instance) return instance;
  const globals = globalThis as { localStorage?: KeyValueStore; BroadcastChannel?: new (name: string) => unknown };
  let store: KeyValueStore | undefined;
  try {
    store = globals.localStorage ?? undefined;
  } catch {
    // Reading localStorage throws when the browser blocks storage.
  }
  const channel = typeof globals.BroadcastChannel === 'function' ? (new globals.BroadcastChannel(CHANNEL) as Channel) : undefined;
  instance = new SimulatedServer({ store, channel });
  return instance;
}

/** Only for tests: the next browserServer() makes a new server. */
export function resetBrowserServerForTests(): void {
  instance = undefined;
}
