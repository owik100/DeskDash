/**
 * DeskDash colors. Every default color of the app comes from here, so they belong together:
 *
 * - Neutrals (backgrounds, text, lines) are the warm graphite and bone of the DeskDash mark (constants/brand-mark.ts).
 *   The app's own accent (buttons, the active tab) is the bone ink itself, not a color.
 * - Data colors are named colors of one quiet chroma (OKLCH C 0.115). Eight of them have an order (PaletteOrder) for
 *   several series in one chart; neighbours stay apart for color-blind readers too (protanopia/deuteranopia
 *   ΔE ≥ 8.6, normal vision ≥ 17.7, both schemes; checked with the dataviz palette validator).
 * - Warning and critical are kept for status only: no accent is close to them (temperature is orchid, not rose,
 *   for that reason). Clay, an orange (hue 50, a little stronger in the light theme, where it would be brown), stands between
 *   the two, ΔE ≥ 10 from each. It is for the Claude limits, whose percentages say the level too, and for
 *   cryptocurrencies, which have no levels; it is in no series order.
 *
 * Users may pick their own colors later (config.accent takes a palette name or a #hex); the defaults are the
 * starting point that always fits together.
 */

export type Scheme = 'light' | 'dark';

/** Named accents, each with its dark- and light-theme value (the light one darker, to stand out on white). */
export const Palette = {
  iris: { dark: '#5987cb', light: '#3c69aa' },
  rose: { dark: '#c76d7f', light: '#984357' },
  violet: { dark: '#9d81ce', light: '#765ba4' },
  teal: { dark: '#00928c', light: '#008f88' },
  sky: { dark: '#3ba9d3', light: '#0b8db6' },
  lime: { dark: '#95a54d', light: '#6f7d21' },
  orchid: { dark: '#9d598f', light: '#7b396e' },
  jade: { dark: '#48a474', light: '#1f8254' },
  clay: { dark: '#cd7f51', light: '#b66028' },
} as const satisfies Record<string, Record<Scheme, string>>;

export type PaletteName = keyof typeof Palette;

/** The same names in one scheme: what a widget looks a palette name up in (ThemeTokens.palette). */
export type SchemePalette = Record<PaletteName, string>;

/** The palette of one scheme. */
export function schemePalette(palette: Record<PaletteName, Record<Scheme, string>>, scheme: Scheme): SchemePalette {
  return Object.fromEntries(Object.entries(palette).map(([name, colors]) => [name, colors[scheme]])) as SchemePalette;
}

/** Order for several series in one chart: always from the start, never skipping or cycling. */
export const PaletteOrder: readonly PaletteName[] = ['iris', 'rose', 'sky', 'lime', 'orchid', 'jade', 'violet', 'teal'];

/** Accent by the area of the data key, used when the widget's config sets none. First match wins. */
export const AreaAccents: { match: (key: string) => boolean; color: PaletteName | `#${string}` }[] = [
  { match: key => key.endsWith('.temp'), color: 'orchid' },
  { match: key => key.startsWith('cpu.'), color: 'iris' },
  { match: key => key.startsWith('gpu.'), color: 'jade' },
  { match: key => key.startsWith('ram.'), color: 'violet' },
  { match: key => key.startsWith('audio.') || key.startsWith('mic.') || key.startsWith('media.'), color: 'sky' },
  { match: key => key.startsWith('net.'), color: 'lime' },
  // The dot on an app that runs.
  { match: key => key.startsWith('apps.'), color: 'jade' },
  { match: key => key.startsWith('shortcuts.'), color: 'iris' },
  // What records or streams is red everywhere, and only then.
  { match: key => key.startsWith('obs.'), color: 'rose' },
  { match: key => key.startsWith('disk.'), color: 'teal' },
  // Green as the dot on an app that runs. Not clay: the ones that wait are in the warning color, which is close to it.
  { match: key => key.startsWith('ai.'), color: 'jade' },
  { match: key => key.startsWith('claude.'), color: 'clay' },
  { match: key => key.startsWith('codex.'), color: 'teal' },
  { match: key => key.startsWith('opencode.'), color: 'violet' },
  // Not jade or rose: those say that a rate went up or down.
  { match: key => key.startsWith('currency.'), color: 'iris' },
  { match: key => key.startsWith('crypto.'), color: 'clay' },
  // The orange of the feed sign.
  { match: key => key.startsWith('feed.'), color: 'clay' },
  // A red for YouTube, the user's wish: close to critical, but a channel has no levels. Not a name of the palette, which
  // has no red to choose for other widgets.
  { match: key => key.startsWith('channel.'), color: '#dc3a3f' },
  { match: key => key.startsWith('twitch.'), color: 'violet' },
  // The first of the order: a widget's other calendars take the next ones (lib/calendars/agenda.ts).
  { match: key => key.startsWith('calendar.'), color: 'iris' },
  // Green as a charged battery; the system (uptime) in the blue of the audio, as only rose is left, kept off data.
  { match: key => key.startsWith('battery.'), color: 'jade' },
  { match: key => key.startsWith('system.'), color: 'sky' },
];

/**
 * The first look's colors: blue-violet neutrals and brighter data colors (OKLCH 275 neutrals, chroma ~0.15 accents).
 * The Neon widget style shows dashboards in them, and the admin panel keeps them as its own (web/admin/src/theme.ts).
 * The same palette names, so config.accent fits every style.
 */
export const NeonPalette: Record<PaletteName, Record<Scheme, string>> = {
  iris: { dark: '#5d80ef', light: '#4261cd' },
  rose: { dark: '#c23d61', light: '#9f1746' },
  violet: { dark: '#a984fb', light: '#8b65d8' },
  teal: { dark: '#048681', light: '#056662' },
  sky: { dark: '#0bafd7', light: '#058eaf' },
  lime: { dark: '#7fb125', light: '#659003' },
  orchid: { dark: '#a14bae', light: '#812b8f' },
  jade: { dark: '#07a366', light: '#00814f' },
  clay: { dark: '#e07937', light: '#c85d00' },
};

export type NeonColors = Pick<ThemeTokens, 'bg' | 'card' | 'line' | 'text' | 'muted' | 'track' | 'accent' | 'ok' | 'glow'>;

export const NeonNeutrals: Record<Scheme, NeonColors> = {
  light: {
    bg: '#f4f5fa',
    card: '#ffffff',
    line: '#dfe1e9',
    text: '#181a24',
    muted: '#666b7e',
    track: '#e5e7f0',
    accent: NeonPalette.iris.light,
    ok: NeonPalette.jade.light,
    glow: 0.6,
  },
  dark: {
    bg: '#0c0e14',
    card: '#171922',
    line: '#282b35',
    text: '#edeef4',
    muted: '#9397a8',
    track: '#252732',
    accent: NeonPalette.iris.dark,
    ok: NeonPalette.jade.dark,
    glow: 1,
  },
};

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
  /** How strong the glow under rings is (0 = none), where the widget style draws one. */
  glow: number;
  /** The data colors by name, in this scheme: what config.accent ("jade") and the areas (CPU, GPU...) take. */
  palette: SchemePalette;
}

export const Themes: Record<Scheme, ThemeTokens> = {
  light: {
    scheme: 'light',
    bg: '#f6f5f2',
    card: '#ffffff',
    line: '#e3e1dc',
    text: '#1c1b19',
    muted: '#6a6761',
    track: '#ebe9e4',
    accent: '#1c1b19',
    warning: '#d38406',
    critical: '#d42325',
    ok: Palette.jade.light,
    glow: 0.6,
    palette: schemePalette(Palette, 'light'),
  },
  dark: {
    scheme: 'dark',
    bg: '#121110',
    card: '#1c1b19',
    line: '#2c2a27',
    text: '#f1ece2',
    muted: '#8f8a80',
    track: '#2e2c29',
    accent: '#f1ece2',
    warning: '#f5af20',
    critical: '#fc4540',
    ok: Palette.jade.dark,
    glow: 1,
    palette: schemePalette(Palette, 'dark'),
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
