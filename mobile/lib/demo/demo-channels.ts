import type { JsonValue } from '../protocol/types';

/** The channels of the demo and of the simulation: made up, and slowly growing. */
const channel = (id: string, name: string, followers: number, views: number, videos: number) => ({ id, name, service: 'youtube', key: `channel.${id}.stats`, followers, views, videos });

export const DEMO_CHANNELS = [
  channel('00000000e001', 'Example Studio', 128_000, 34_500_000, 412),
  channel('00000000e002', 'Example Cooks', 8_420, 961_000, 87),
] as const;

/** The numbers at second `t` for the key of a demo channel, as the server's ChannelReport; undefined for any other key. */
export function demoChannel(key: string, t: number): JsonValue | undefined {
  const found = DEMO_CHANNELS.find(c => c.key === key);
  if (!found) return undefined;
  // New ones every 15 minutes, as often as the server asks; the views start again after a year.
  const quarters = Math.floor(t / 900) % 35_000;
  return { at: Math.floor(t / 900) * 900, service: found.service, name: found.name, link: null, followers: found.followers, views: found.views + quarters * 23, videos: found.videos };
}
