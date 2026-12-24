import type { JsonValue } from '../protocol/types';

/** The feeds of the demo and of the simulation: made up, so their headlines have no article to open. */
interface DemoFeed {
  id: string;
  name: string;
  url: string;
  key: string;
  /** A new one this often, in minutes. */
  every: number;
  headlines: readonly string[];
}

const feed = (id: string, name: string, url: string, every: number, headlines: readonly string[]): DemoFeed => ({ id, name, url, key: `feed.${id}.items`, every, headlines });

export const DEMO_FEEDS: readonly DemoFeed[] = [
  feed('00000000d001', 'The Daily Example', 'https://daily.example/feed', 25, [
    'City opens a bicycle bridge over the river after three years of work',
    'Night trains are back: ten new routes from the spring',
    'Library lends out tools, and the drill is the most wanted',
    'Snow expected in the hills by the weekend',
    'Lighthouse keeper retires after forty years and one storm to remember',
    'Volunteers count the birds of the whole coast in one morning',
    'Small bakery wins the prize for the best rye bread',
    'Museum finds a lost map behind another map',
  ]),
  feed('00000000d002', 'Tech Example', 'https://tech.example/rss', 70, [
    'Ten keyboards compared: the quiet ones win',
    'An old game gets a new level, thirty years later',
    'Phones that last two days: what changed in batteries',
    'A tiny computer runs a weather station for a year on one charge',
    'Why your next monitor may be paper',
    'Open maps now know every bench in town',
  ]),
  feed('00000000d003', 'Example Releases', 'https://code.example/releases.atom', 60 * 50, ['Example 4.2.0', 'Example 4.1.3', 'Example 4.1.2', 'Example 4.1.0', 'Example 4.0.0']),
];

/** The news at second `t` for the key of a demo feed, as the server's FeedReport; undefined for any other key. */
export function demoFeed(key: string, t: number): JsonValue | undefined {
  const found = DEMO_FEEDS.find(f => f.key === key);
  if (!found) return undefined;
  const every = found.every * 60;
  const { headlines } = found;
  // A little into the first one, so the newest is not always "now".
  const last = Math.floor(t / every);
  return {
    at: Math.floor(t / 900) * 900,
    title: found.name,
    // Versions only go up, so they stay in their order.
    items: headlines.map((_, i) => ({ title: found.id === '00000000d003' ? headlines[i] : headlines[(((i - last) % headlines.length) + headlines.length) % headlines.length], link: null, at: (last - i) * every })),
  };
}
