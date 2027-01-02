/**
 * A channel's numbers as the server sends them (DeskDash.Core ChannelReport), checked, and their texts. The same for
 * every service: what differs is in SERVICES. No React here: tested under Node (channel.test.ts).
 */
import type { JsonValue } from '../protocol/types';
import { keysIn } from '../rotation.ts';

/** The slots of a widget's channels, in the order they are shown. */
export const CHANNEL_SLOTS = ['value', 'channel2', 'channel3', 'channel4', 'channel5'] as const;

/** The data keys of a widget's channels, each once. */
export const channelKeysOf = (bind: Readonly<Record<string, string>>): string[] => keysIn(CHANNEL_SLOTS, bind);

export interface ChannelReport {
  /** Where the channel is: "youtube", "twitch". */
  service: string;
  name: string;
  /** The page a tap on the service opens: the channel's, or the service's own. */
  link: string | null;
  /** null: the channel hides them. */
  followers: number | null;
  /** null: not known. */
  views: number | null;
  videos: number | null;
}

/** What each service calls itself and those who follow a channel there, one and many. */
const SERVICES: Record<string, { name: string; home: string; followers: readonly [string, string] }> = {
  youtube: { name: 'YouTube', home: 'https://www.youtube.com/', followers: ['subscriber', 'subscribers'] },
  twitch: { name: 'Twitch', home: 'https://www.twitch.tv/', followers: ['follower', 'followers'] },
};

export const serviceName = (service: string): string => SERVICES[service]?.name ?? service;

const count = (value: JsonValue | undefined) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

/** The report from a data value; null when there is none or the value is not one. */
export function readChannel(value: JsonValue | undefined): ChannelReport | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const { service, name, link, followers, views, videos } = value as Record<string, JsonValue>;
  if (typeof service !== 'string' || !service || typeof name !== 'string') return null;
  const page = typeof link === 'string' && link.startsWith('https://') ? link : (SERVICES[service]?.home ?? null);
  return { service, name: name || serviceName(service), link: page, followers: count(followers), views: count(views), videos: count(videos) };
}

const UNITS = [
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
] as const;

const grouped = (n: number) => String(Math.floor(n)).replace(/\B(?=(\d{3})+$)/g, ',');

/**
 * "987", "1,230", "12.3K", "4.56M": three digits from ten thousand up, as YouTube gives no more of its subscribers. Cut,
 * not rounded, as YouTube does: a channel has a million only when it does.
 */
export function countText(n: number): string {
  const unit = n < 10_000 ? undefined : UNITS.find(([size]) => n >= size);
  if (!unit) return grouped(n);
  const [size, letter] = unit;
  const scale = n < 10 * size ? 100 : n < 100 * size ? 10 : 1;
  return `${Math.floor((n * scale) / size) / scale}${letter}`;
}

const word = (n: number | null, [one, many]: readonly [string, string]) => (n === 1 ? one : many);

/** "subscribers", under their number. */
export function followersWord({ service, followers }: ChannelReport): string {
  return word(followers, SERVICES[service]?.followers ?? ['follower', 'followers']);
}

/** "Hidden" when the channel does not show them. */
export const followersText = ({ followers }: ChannelReport): string => (followers === null ? 'Hidden' : countText(followers));

/** "34.5M views", "412 videos"; those turned off or not known are left out. */
export function statTexts(report: ChannelReport, show: { views: boolean; videos: boolean }): string[] {
  return [
    show.views && report.views !== null && `${countText(report.views)} ${word(report.views, ['view', 'views'])}`,
    show.videos && report.videos !== null && `${countText(report.videos)} ${word(report.videos, ['video', 'videos'])}`,
  ].filter(text => text !== false);
}

/** For a screen reader. */
export function channelSaid(report: ChannelReport, stats: readonly string[]): string {
  const followers = report.followers === null ? `${followersWord(report)} hidden` : `${grouped(report.followers)} ${followersWord(report)}`;
  return [`${report.name} on ${serviceName(report.service)}`, followers, ...stats].join(', ');
}
