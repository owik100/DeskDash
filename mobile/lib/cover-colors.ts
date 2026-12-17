/**
 * The colors of a "Now playing" card that takes its color from the cover (option coverColor): the card in the
 * cover's color (media.now's color, read on the PC), with text that reads on it. No React here: tested under Node
 * (cover-colors.test.ts) on many colors.
 */

type Rgb = [number, number, number];
type Scheme = 'light' | 'dark';

export interface CoverCard {
  /** The card's background: the cover's color, lighter or darker when the text needs it. */
  background: string;
  /** Text, icons, the play/pause disc, the bars: white or near black. */
  text: string;
  /** The smaller text (artist, times, the title of the card). */
  muted: string;
  /** Under the filled part of a bar. */
  track: string;
  /** Lines, as the badge's outline. */
  line: string;
}

export const LIGHT_TEXT = '#ffffff';
export const DARK_TEXT = '#141414';
/** WCAG AA for text: the title, the artist. */
export const MIN_TEXT_CONTRAST = 4.5;
/** WCAG AA for large text and for icons and bars: the smaller, muted text is kept at least this far from the card. */
export const MIN_MUTED_CONTRAST = 3;
/** The muted text: this share of the text's color over the card's. */
const MUTED_SHARE = 0.72;
/** In the dark theme the card is no lighter than this (HSL lightness), so it does not glare at night. */
export const DARK_MAX_LIGHTNESS = 0.32;
/** Neon colors are calmed down to this saturation (HSL). */
const MAX_SATURATION = 0.8;
/** The shade under the text over the cover is no lighter than this: white text reads on it. */
const SHADE_MAX_LIGHTNESS = 0.12;

export function parseHex(color: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex(rgb: Rgb): string {
  return `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance. */
function luminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio of two colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(parseHex(a)!), luminance(parseHex(b)!)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Hue (0–360), saturation and lightness (0–1). */
export function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [rs, gs, bs] = [r / 255, g / 255, b / 255];
  const max = Math.max(rs, gs, bs);
  const min = Math.min(rs, gs, bs);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rs ? ((gs - bs) / d + (gs < bs ? 6 : 0)) * 60 : max === gs ? ((bs - rs) / d + 2) * 60 : ((rs - gs) / d + 4) * 60;
  return [h, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255].map(Math.round) as Rgb;
}

const mix = (a: Rgb, b: Rgb, share: number): Rgb => [0, 1, 2].map(i => a[i] * share + b[i] * (1 - share)) as Rgb;

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex)!;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * The card for a cover's color in the theme, or null for a color that is not #rrggbb. The text is white or near
 * black, whichever reads better (white in the dark theme); when it would read less than MIN_TEXT_CONTRAST (or the
 * muted text less than MIN_MUTED_CONTRAST), the card goes darker or lighter, in the same hue, until it does.
 */
export function coverCard(color: string, scheme: Scheme): CoverCard | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const [h, s0, l0] = toHsl(rgb);
  const s = Math.min(s0, MAX_SATURATION);
  let l = scheme === 'dark' ? Math.min(l0, DARK_MAX_LIGHTNESS) : l0;
  const start = toHex(fromHsl(h, s, l));
  const text = scheme === 'dark' || contrast(LIGHT_TEXT, start) >= contrast(DARK_TEXT, start) ? LIGHT_TEXT : DARK_TEXT;
  // White text: darker; dark text: lighter. Black and white always pass, so this ends.
  const step = text === LIGHT_TEXT ? -0.01 : 0.01;
  for (;;) {
    const background = fromHsl(h, s, l);
    const muted = toHex(mix(parseHex(text)!, background, MUTED_SHARE));
    const hex = toHex(background);
    const done = l <= 0 || l >= 1;
    if ((contrast(text, hex) >= MIN_TEXT_CONTRAST && contrast(muted, hex) >= MIN_MUTED_CONTRAST) || done) {
      return { background: hex, text, muted, track: rgba(text, 0.3), line: rgba(text, 0.35) };
    }
    l = Math.min(1, Math.max(0, l + step));
  }
}

/** The shade under the text over the cover, in the cover's color made dark (white text over it); null: not a color. */
export function coverShade(color: string): string | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const [h, s, l] = toHsl(rgb);
  return toHex(fromHsl(h, Math.min(s, MAX_SATURATION), Math.min(l, SHADE_MAX_LIGHTNESS)));
}
