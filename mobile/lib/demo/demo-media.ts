import type { JsonValue } from '../protocol/types';

/**
 * The demo's music: two made-up apps with a player each, as on a PC. "Demo Player" plays two tracks one after
 * another, with play/pause, next, previous and covers drawn here (as PNG, which the phone's Image shows on Android
 * too); "Browser" has a live radio, paused. Which one media.now shows: the one chosen (media.setSource), or the one
 * that last started playing; each has its own volume (media.setVolume). The state is part of the demo's audio, so in
 * the web simulation the phone and the panel's preview play the same.
 */

export interface DemoTrack {
  title: string;
  artist: string;
  album: string | null;
  /** Seconds. */
  duration: number;
  /** The cover's id in media.now; null: none (the widget then shows its color). */
  art: string | null;
  /** The cover's main color, as the PC reads it (DeskDash.Core CoverColor) from the cover drawn here. */
  color: string | null;
}

export interface DemoApp {
  source: { id: string; name: string };
  tracks: readonly DemoTrack[];
}

export const DEMO_APPS: readonly DemoApp[] = [
  {
    source: { id: 'DemoPlayer.exe', name: 'Demo Player' },
    tracks: [
      { title: 'Paper Lanterns', artist: 'Northwind Quartet', album: 'Low Tide', duration: 214, art: 'demo-lanterns', color: '#2a5547' },
      { title: 'Glass Orchard', artist: 'Mira Sol', album: 'Glass Orchard', duration: 187, art: 'demo-orchard', color: '#75748a' },
    ],
  },
  {
    source: { id: 'Browser', name: 'Browser' },
    tracks: [{ title: 'Night Shift Radio, live', artist: 'The Static Hours', album: null, duration: 241, art: null, color: null }],
  },
];

/** Every track of every app, for what does not care which app plays it. */
export const DEMO_TRACKS: readonly DemoTrack[] = DEMO_APPS.flatMap(app => app.tracks);

/** Previous restarts the track after this many seconds of it, as players do. */
const RESTART_AFTER = 3;

/** One app's player. */
export interface DemoPlayer {
  /** Index in its app's tracks of the track that started at `at` (playing) or is paused. */
  track: number;
  playing: boolean;
  /** Playing: the Unix second the track started (the ones after it follow); paused: the seconds played of it. */
  at: number;
  /** The app's own volume, 0–100. */
  volume: number;
}

export interface DemoMedia {
  /** One for each of DEMO_APPS, in order. */
  players: DemoPlayer[];
  /** The app chosen (index in DEMO_APPS), or null: auto, `followed`. */
  chosen: number | null;
  /** The app that last started playing. */
  followed: number;
}

/** The player plays from its first track at second 0, the browser's radio is paused, the app volumes as set. */
export const initialMedia = (): DemoMedia => ({
  players: [
    { track: 0, playing: true, at: 0, volume: 80 },
    { track: 0, playing: false, at: 0, volume: 100 },
  ],
  chosen: null,
  followed: 0,
});

const isIndex = (value: unknown, length: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;

function isPlayer(value: unknown, app: DemoApp): value is DemoPlayer {
  const player = value as Partial<DemoPlayer> | null | undefined;
  return (
    isIndex(player?.track, app.tracks.length) &&
    typeof player!.playing === 'boolean' &&
    typeof player!.at === 'number' &&
    Number.isFinite(player!.at) &&
    player!.at >= 0 &&
    typeof player!.volume === 'number' &&
    player!.volume >= 0 &&
    player!.volume <= 100
  );
}

export function isDemoMedia(value: unknown): value is DemoMedia {
  const media = value as Partial<DemoMedia> | null | undefined;
  return (
    Array.isArray(media?.players) &&
    media.players.length === DEMO_APPS.length &&
    media.players.every((player, i) => isPlayer(player, DEMO_APPS[i])) &&
    (media.chosen === null || isIndex(media.chosen, DEMO_APPS.length)) &&
    isIndex(media.followed, DEMO_APPS.length)
  );
}

export function copyMedia(media: DemoMedia): DemoMedia {
  return { ...media, players: media.players.map(player => ({ ...player })) };
}

/** The app media.now shows: the chosen one, else the one followed. */
export const shownApp = (media: DemoMedia): number => media.chosen ?? media.followed;

/** The track (index in its app's tracks) and the seconds played of it, of one app's player at second `t`. */
export function playerAt(player: DemoPlayer, app: DemoApp, t: number): { track: number; position: number } {
  if (!player.playing) return { track: player.track, position: Math.min(player.at, app.tracks[player.track].duration) };
  const cycle = app.tracks.reduce((sum, track) => sum + track.duration, 0);
  let track = player.track;
  let position = Math.max(0, t - player.at) % cycle;
  while (position >= app.tracks[track].duration) {
    position -= app.tracks[track].duration;
    track = (track + 1) % app.tracks.length;
  }
  return { track, position };
}

/** The shown app's track and place at second `t`. */
export function mediaAt(media: DemoMedia, t: number): { app: number; track: number; position: number } {
  const app = shownApp(media);
  return { app, ...playerAt(media.players[app], DEMO_APPS[app], t) };
}

/** media.now at second `t`, as the server sends it. */
export function demoMediaNow(media: DemoMedia, t: number): JsonValue {
  const { app, track, position } = mediaAt(media, t);
  const now = DEMO_APPS[app].tracks[track];
  const many = DEMO_APPS[app].tracks.length > 1;
  return {
    title: now.title,
    artist: now.artist,
    album: now.album,
    source: { ...DEMO_APPS[app].source },
    sources: DEMO_APPS.map((a, i) => ({ ...a.source, playing: media.players[i].playing })),
    auto: media.chosen === null,
    playing: media.players[app].playing,
    canPlayPause: true,
    canPrev: many,
    canNext: many,
    canSeek: true,
    art: now.art,
    color: now.color,
    position: Math.floor(position),
    duration: now.duration,
    volume: media.players[app].volume,
  };
}

/** The shown app's player made anew: at `position` seconds of `track`, playing or paused, at second `t`. */
function withShown(media: DemoMedia, track: number, position: number, playing: boolean, t: number): DemoMedia {
  const app = shownApp(media);
  const players = media.players.map((player, i) =>
    i === app ? { ...player, track, playing, at: playing ? t - position : position } : { ...player },
  );
  // Auto follows the app that last started playing.
  return { ...media, players, followed: playing && !media.players[app].playing ? app : media.followed };
}

export function playPause(media: DemoMedia, t: number): DemoMedia {
  const { track, position } = mediaAt(media, t);
  return withShown(media, track, position, !media.players[shownApp(media)].playing, t);
}

export function nextTrack(media: DemoMedia, t: number): DemoMedia {
  const { app, track } = mediaAt(media, t);
  return withShown(media, (track + 1) % DEMO_APPS[app].tracks.length, 0, media.players[app].playing, t);
}

/** Goes to `seconds` of the track that plays at second `t`, kept inside it. */
export function seekTrack(media: DemoMedia, t: number, seconds: number): DemoMedia {
  const { app, track } = mediaAt(media, t);
  const length = DEMO_APPS[app].tracks[track].duration;
  return withShown(media, track, Math.min(Math.max(0, Math.round(seconds)), length), media.players[app].playing, t);
}

/** Back to the start of the track, or to the previous one in its first seconds. */
export function previousTrack(media: DemoMedia, t: number): DemoMedia {
  const { app, track, position } = mediaAt(media, t);
  const count = DEMO_APPS[app].tracks.length;
  const back = position >= RESTART_AFTER ? track : (track + count - 1) % count;
  return withShown(media, back, 0, media.players[app].playing, t);
}

/** media.setSource: an app's id, or "auto"; null for an id that is no app. */
export function chooseSource(media: DemoMedia, id: string): DemoMedia | null {
  if (id === 'auto') return { ...copyMedia(media), chosen: null };
  const app = DEMO_APPS.findIndex(a => a.source.id === id);
  return app < 0 ? null : { ...copyMedia(media), chosen: app };
}

/** media.setVolume: the shown app's own volume. */
export function setAppVolume(media: DemoMedia, level: number): DemoMedia {
  const app = shownApp(media);
  const copy = copyMedia(media);
  copy.players[app].volume = Math.round(Math.min(100, Math.max(0, level)));
  return copy;
}

// Covers: a few shapes over a gradient, made into a PNG once, when first shown.

const ART_SIZE = 64;
type Rgb = [number, number, number];
const covers = new Map<string, string>();

const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * k)) as Rgb;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Paper Lanterns: a dusk from deep green to amber, three round lanterns glowing on it. */
function lanterns(x: number, y: number): Rgb {
  let color = mix(rgb(0x1f4f47), rgb(0xe8b04b), clamp01(y / ART_SIZE) ** 1.4);
  for (const [cx, cy, r] of [[18, 22, 8], [40, 16, 6], [48, 38, 9]]) {
    const d = Math.hypot(x - cx, y - cy);
    if (d < r) color = mix(rgb(0xffd98a), rgb(0xf08a3c), d / r);
    else if (d < r + 6) color = mix(color, rgb(0xffc56b), 0.35 * (1 - (d - r) / 6));
  }
  return color;
}

/** Glass Orchard: plum to teal across, with rings like ripples in glass. */
function orchard(x: number, y: number): Rgb {
  const base = mix(rgb(0x7a3b5c), rgb(0x6ec1c9), clamp01((x + y) / (2 * ART_SIZE)));
  const d = Math.hypot(x - 22, y - 42);
  const ring = Math.abs(Math.sin(d / 3.2));
  return ring > 0.93 ? mix(base, rgb(0xf3f0e8), 0.55) : base;
}

const PAINTERS: Record<string, (x: number, y: number) => Rgb> = { 'demo-lanterns': lanterns, 'demo-orchard': orchard };

/** A demo cover as a data: URI; undefined for an id that is not one. */
export function demoArtUri(id: string): string | undefined {
  const painter = PAINTERS[id];
  if (!painter) return undefined;
  let uri = covers.get(id);
  if (!uri) {
    uri = `data:image/png;base64,${base64(png(ART_SIZE, ART_SIZE, painter))}`;
    covers.set(id, uri);
  }
  return uri;
}

/** An RGB PNG; the pixels stored without compression (a cover is a few kB, made once). */
function png(width: number, height: number, pixel: (x: number, y: number) => Rgb): Uint8Array {
  const raw = new Uint8Array(height * (1 + 3 * width));
  for (let y = 0, i = 0; y < height; y++) {
    raw[i++] = 0; // no filter
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x + 0.5, y + 0.5);
      raw[i++] = r;
      raw[i++] = g;
      raw[i++] = b;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, deflate, no filter method, not interlaced
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  return concat([Uint8Array.from(signature), chunk('IHDR', header), chunk('IDAT', zlibStored(raw)), chunk('IEND', new Uint8Array(0))]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** zlib with deflate's stored blocks (no compression). */
function zlibStored(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [Uint8Array.from([0x78, 0x01])];
  for (let offset = 0; offset < data.length || offset === 0; offset += 65535) {
    const block = data.subarray(offset, Math.min(offset + 65535, data.length));
    const last = offset + 65535 >= data.length;
    const head = Uint8Array.from([last ? 1 : 0, block.length & 255, block.length >> 8, ~block.length & 255, (~block.length >> 8) & 255]);
    parts.push(head, block);
    if (last) break;
  }
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, ((b << 16) | a) >>> 0);
  parts.push(adler);
  return concat(parts);
}

let crcTable: Uint32Array | undefined;

function crc32(data: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64[n & 63] : '=';
  }
  return out;
}
