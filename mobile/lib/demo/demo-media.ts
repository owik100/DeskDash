import type { JsonValue } from '../protocol/types';

/**
 * The demo's music player: three made-up tracks that play one after another, with play/pause, next and previous,
 * and covers drawn here (as PNG, which the phone's Image shows on Android too). Its state is part of the demo's
 * audio, so in the web simulation the phone and the panel's preview play the same track.
 */

export interface DemoTrack {
  title: string;
  artist: string;
  album: string | null;
  source: { id: string; name: string };
  /** Seconds. */
  duration: number;
  /** The cover's id in media.now; null: none (the widget then shows its color). */
  art: string | null;
  /** The cover's main color, as the PC reads it (DeskDash.Core CoverColor) from the cover drawn here. */
  color: string | null;
}

export const DEMO_TRACKS: readonly DemoTrack[] = [
  { title: 'Paper Lanterns', artist: 'Northwind Quartet', album: 'Low Tide', source: { id: 'DemoPlayer.exe', name: 'Demo Player' }, duration: 214, art: 'demo-lanterns', color: '#2a5547' },
  { title: 'Glass Orchard', artist: 'Mira Sol', album: 'Glass Orchard', source: { id: 'DemoPlayer.exe', name: 'Demo Player' }, duration: 187, art: 'demo-orchard', color: '#75748a' },
  { title: 'Night Shift Radio, live', artist: 'The Static Hours', album: null, source: { id: 'Browser', name: 'Browser' }, duration: 241, art: null, color: null },
];

const CYCLE = DEMO_TRACKS.reduce((sum, track) => sum + track.duration, 0);
/** Previous restarts the track after this many seconds of it, as players do. */
const RESTART_AFTER = 3;

export interface DemoMedia {
  /** Index in DEMO_TRACKS of the track that started at `at` (playing) or is paused. */
  track: number;
  playing: boolean;
  /** Playing: the Unix second the track started (the ones after it follow); paused: the seconds played of it. */
  at: number;
}

/** Playing from the first track at second 0: like the other demo values, what plays is a function of the time. */
export const initialMedia = (): DemoMedia => ({ track: 0, playing: true, at: 0 });

export function isDemoMedia(value: unknown): value is DemoMedia {
  const media = value as Partial<DemoMedia> | null | undefined;
  return (
    Number.isInteger(media?.track) &&
    media!.track! >= 0 &&
    media!.track! < DEMO_TRACKS.length &&
    typeof media!.playing === 'boolean' &&
    typeof media!.at === 'number' &&
    Number.isFinite(media!.at) &&
    media!.at >= 0
  );
}

/** The track and the seconds played of it at second `t`. */
export function mediaAt(media: DemoMedia, t: number): { track: number; position: number } {
  if (!media.playing) return { track: media.track, position: Math.min(media.at, DEMO_TRACKS[media.track].duration) };
  let track = media.track;
  let position = Math.max(0, t - media.at) % CYCLE;
  while (position >= DEMO_TRACKS[track].duration) {
    position -= DEMO_TRACKS[track].duration;
    track = (track + 1) % DEMO_TRACKS.length;
  }
  return { track, position };
}

/** media.now at second `t`, as the server sends it. */
export function demoMediaNow(media: DemoMedia, t: number): JsonValue {
  const { track, position } = mediaAt(media, t);
  const now = DEMO_TRACKS[track];
  return {
    title: now.title,
    artist: now.artist,
    album: now.album,
    source: { ...now.source },
    playing: media.playing,
    canPlayPause: true,
    canPrev: true,
    canNext: true,
    canSeek: true,
    art: now.art,
    color: now.color,
    position: Math.floor(position),
    duration: now.duration,
  };
}

/** The track at `position` seconds of it, playing or paused, at second `t`. */
const at = (track: number, position: number, playing: boolean, t: number): DemoMedia =>
  playing ? { track, playing, at: t - position } : { track, playing, at: position };

export function playPause(media: DemoMedia, t: number): DemoMedia {
  const { track, position } = mediaAt(media, t);
  return at(track, position, !media.playing, t);
}

export function nextTrack(media: DemoMedia, t: number): DemoMedia {
  const { track } = mediaAt(media, t);
  return at((track + 1) % DEMO_TRACKS.length, 0, media.playing, t);
}

/** Goes to `seconds` of the track that plays at second `t`, kept inside it. */
export function seekTrack(media: DemoMedia, t: number, seconds: number): DemoMedia {
  const { track } = mediaAt(media, t);
  return at(track, Math.min(Math.max(0, Math.round(seconds)), DEMO_TRACKS[track].duration), media.playing, t);
}

/** Back to the start of the track, or to the previous one in its first seconds. */
export function previousTrack(media: DemoMedia, t: number): DemoMedia {
  const { track, position } = mediaAt(media, t);
  const back = position >= RESTART_AFTER ? track : (track + DEMO_TRACKS.length - 1) % DEMO_TRACKS.length;
  return at(back, 0, media.playing, t);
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
