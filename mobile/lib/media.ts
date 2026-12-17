import { DEMO_URL } from './demo/demo-data.ts';
import { demoArtUri } from './demo/demo-media.ts';
import type { JsonValue } from './protocol/types';
import type { Option } from './widget-logic';

/** media.now as the server sends it (DeskDash.Core MediaProvider), checked. */
export interface MediaNow {
  title: string;
  artist: string | null;
  album: string | null;
  source: { id: string; name: string };
  /** The apps there are to choose from (media.setSource); empty from an older server. */
  sources: MediaSource[];
  /** No app is chosen: the one that last started playing is shown. */
  auto: boolean;
  playing: boolean;
  canPlayPause: boolean;
  canPrev: boolean;
  canNext: boolean;
  /** media.seek works: the app lets the place in the track be changed (only with a duration). */
  canSeek: boolean;
  /** The cover's id for /api/media/art/{id}; null when the track has none. */
  art: string | null;
  /** The cover's main color, "#rrggbb" (read on the PC); null without a cover or from an older server. */
  color: string | null;
  /** Seconds; both null when the app reports no time. */
  position: number | null;
  duration: number | null;
  /** The app's own volume 0–100 (media.setVolume); null when Windows has none for it, or from an older server. */
  volume: number | null;
}

export interface MediaSource {
  id: string;
  name: string;
  playing: boolean;
}

const text = (value: JsonValue | undefined): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;
const flag = (value: JsonValue | undefined): boolean => value === true;
const seconds = (value: JsonValue | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

/** media.now from a data value; null when nothing plays or the value is not one (an older or newer server). */
export function readMediaNow(value: JsonValue | undefined): MediaNow | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value.source;
  const sourceObject = source !== null && typeof source === 'object' && !Array.isArray(source) ? source : {};
  const sources = Array.isArray(value.sources) ? value.sources : [];
  const volume = seconds(value.volume);
  const duration = seconds(value.duration);
  const position = duration === null ? null : Math.min(seconds(value.position) ?? 0, duration);
  return {
    title: text(value.title) ?? '',
    artist: text(value.artist),
    album: text(value.album),
    source: { id: text(sourceObject.id) ?? '', name: text(sourceObject.name) ?? '' },
    sources: sources.flatMap(s => {
      if (s === null || typeof s !== 'object' || Array.isArray(s) || text(s.id) === null) return [];
      return [{ id: text(s.id)!, name: text(s.name) ?? text(s.id)!, playing: flag(s.playing) }];
    }),
    auto: value.auto !== false,
    playing: flag(value.playing),
    canPlayPause: flag(value.canPlayPause),
    canPrev: flag(value.canPrev),
    canNext: flag(value.canNext),
    canSeek: flag(value.canSeek) && duration !== null,
    art: text(value.art),
    color: typeof value.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color.toLowerCase() : null,
    position,
    duration,
    volume: volume === null ? null : Math.min(100, volume),
  };
}

/** The value of media.setSource that goes back to following by itself. */
export const AUTO_SOURCE = 'auto';

/**
 * The choices of the app list: Auto first, then the apps ("Chrome 2" for a second one of the same app, "playing"
 * after those that play), and the one chosen now. Null when there is nothing to choose (one app or none).
 */
export function sourceChoices(now: MediaNow): { options: Option[]; selected: string } | null {
  if (now.sources.length < 2) return null;
  const options = [
    { id: AUTO_SOURCE, label: 'Auto: the app that last started playing' },
    ...now.sources.map(s => {
      const nth = /#(\d+)$/.exec(s.id)?.[1];
      return { id: s.id, label: `${s.name}${nth ? ` ${nth}` : ''}${s.playing ? ' · playing' : ''}` };
    }),
  ];
  return { options, selected: now.auto ? AUTO_SOURCE : now.source.id };
}

/**
 * Whose volume the card shows: the app's own (option volumeOf "app", the default) when the PC gives one and can
 * set it, else the PC's when it has one; null: none.
 */
export function volumeOwner(now: MediaNow | null, of: 'app' | 'pc', appSettable: boolean, pcSettable: boolean): 'app' | 'pc' | null {
  if (of === 'app' && appSettable && now?.volume != null) return 'app';
  return pcSettable ? 'pc' : null;
}

/** Where the phone gets a cover: the server's /api/media/art/{id} (the demo's own). Undefined without a cover. */
export function mediaArtUri(serverUrl: string, art: string | null): string | undefined {
  if (art === null) return undefined;
  if (serverUrl === DEMO_URL) return demoArtUri(art);
  return `${serverUrl.replace(/\/+$/, '')}/api/media/art/${encodeURIComponent(art)}`;
}

/** The place in the track at x px of a progress bar `width` px wide, in whole seconds. */
export function seekSeconds(x: number, width: number, duration: number): number {
  const share = width > 0 ? Math.min(1, Math.max(0, x / width)) : 0;
  return Math.round(share * duration);
}

/** The PC reports a place this close to where the user sent the track: the seek is done. */
export const SEEK_NEAR = 2;

/**
 * Where the progress bar stands: where the finger is while dragging, then where the track was sent until the PC
 * reports a place near it, then the PC's place.
 */
export function shownPosition(position: number, drag: number | null, sent: number | null): number {
  if (drag !== null) return drag;
  if (sent !== null && Math.abs(position - sent) > SEEK_NEAR) return sent;
  return position;
}

/** A time in a track: "0:07", "3:25", "1:02:09". */
export function trackTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
