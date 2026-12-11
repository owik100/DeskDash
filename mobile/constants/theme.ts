/**
 * DeskDash colors. Every default color of the app comes from here, so they belong together:
 *
 * - Neutrals (backgrounds, text, lines) share one slightly blue-violet hue (OKLCH 275), at different lightness.
 * - Accents are eight named colors of the same chroma, at three lightness steps. Their order (PaletteOrder) is
 *   the order for several series in one chart; neighbours stay apart for color-blind readers too
 *   (protanopia/deuteranopia ΔE ≥ 14.7, normal vision ≥ 15; checked with the dataviz palette validator).
 * - Warning and critical are kept for status only: no accent is close to them (temperature is orchid, not rose,
 *   for that reason).
 *
 * Users may pick their own colors later (config.accent takes a palette name or a #hex); the defaults are the
 * starting point that always fits together.
 */

export type Scheme = 'light' | 'dark';

/** Named accents, each with its dark- and light-theme value (the light one darker, to stand out on white). */
export const Palette = {
  iris: { dark: '#5d80ef', light: '#4261cd' },
  rose: { dark: '#c23d61', light: '#9f1746' },
  violet: { dark: '#a984fb', light: '#8b65d8' },
  teal: { dark: '#048681', light: '#056662' },
  sky: { dark: '#0bafd7', light: '#058eaf' },
  lime: { dark: '#7fb125', light: '#659003' },
  orchid: { dark: '#a14bae', light: '#812b8f' },
  jade: { dark: '#07a366', light: '#00814f' },
} as const satisfies Record<string, Record<Scheme, string>>;

export type PaletteName = keyof typeof Palette;

/** Order for several series in one chart: always from the start, never skipping or cycling. */
export const PaletteOrder: readonly PaletteName[] = ['iris', 'rose', 'violet', 'teal', 'sky', 'lime', 'orchid', 'jade'];

/** The app's own color: buttons, active tab, widgets without an area. */
export const BrandAccent: PaletteName = 'iris';

/** Accent by the area of the data key, used when the widget's config sets none. First match wins. */
export const AreaAccents: { match: (key: string) => boolean; color: PaletteName }[] = [
  { match: key => key.endsWith('.temp'), color: 'orchid' },
  { match: key => key.startsWith('cpu.'), color: 'iris' },
  { match: key => key.startsWith('gpu.'), color: 'jade' },
  { match: key => key.startsWith('ram.'), color: 'violet' },
  { match: key => key.startsWith('audio.'), color: 'sky' },
];

/** Colors of one theme. Widgets take everything from here, so a new theme (e.g. AMOLED) is one more object. */
export interface ThemeTokens {
  scheme: Scheme;
  /** Screen background. */
  bg: string;
  /** Widget card. */
  card: string;
  /** Thin border of cards. */
  line: string;
  text: string;
  /** Labels and secondary text. */
  muted: string;
  /** Empty part of rings and bars. */
  track: string;
  accent: string;
  /** Reserved for status; a widget shows them with a label, never by color alone. */
  warning: string;
  critical: string;
  /** Connected, reachable: the connection dot and "Server is reachable"; not a widget status. */
  ok: string;
  /** How strong the glow under rings is (0 = none). */
  glow: number;
}

export const Themes: Record<Scheme, ThemeTokens> = {
  light: {
    scheme: 'light',
    bg: '#f4f5fa',
    card: '#ffffff',
    line: '#dfe1e9',
    text: '#181a24',
    muted: '#666b7e',
    track: '#e5e7f0',
    accent: Palette[BrandAccent].light,
    warning: '#d38406',
    critical: '#d42325',
    ok: '#00814f',
    glow: 0.6,
  },
  dark: {
    scheme: 'dark',
    bg: '#0c0e14',
    card: '#171922',
    line: '#282b35',
    text: '#edeef4',
    muted: '#9397a8',
    track: '#252732',
    accent: Palette[BrandAccent].dark,
    warning: '#f5af20',
    critical: '#fc4540',
    ok: '#07a366',
    glow: 1,
  },
};

/** Colors of the screens from the Expo template (tabs, settings, themed text), taken from the themes above. */
export const Colors = {
  light: {
    text: Themes.light.text,
    background: Themes.light.bg,
    tint: Themes.light.accent,
    icon: Themes.light.muted,
    tabIconDefault: Themes.light.muted,
    tabIconSelected: Themes.light.accent,
  },
  dark: {
    text: Themes.dark.text,
    background: Themes.dark.bg,
    tint: Themes.dark.accent,
    icon: Themes.dark.muted,
    tabIconDefault: Themes.dark.muted,
    tabIconSelected: Themes.dark.accent,
  },
};
