/**
 * How widgets look: their colors on the dashboard screen and the shape of their parts. A dashboard names its style
 * (Dashboard.style, chosen in the panel's editor); a new style is one more entry here. Widgets read everything through
 * useTheme() (colors) and useWidgetShape() (shapes), never from a style directly.
 *
 * - Basic: the brand's own look, in the app's colors (constants/theme.ts): warm graphite and bone, rings made of short
 *   bars like the DeskDash mark, flat fills, plain titles. Color is for the data, not for decoration.
 * - Neon: the first look: blue-violet neutrals, brighter data colors, glowing rings, gradients under charts, titles in
 *   capitals with a dot.
 *
 * Plain values with a relative import: the admin panel lists the styles from here too (alias @widget-styles).
 */

import { NeonNeutrals, NeonPalette, Themes, schemePalette, type Scheme, type ThemeTokens } from './theme.ts';

export type WidgetStyleId = 'basic' | 'neon';

export interface WidgetShape {
  /** Corner radius of a card, and of a small (compact) one. */
  radius: number;
  compactRadius: number;
  /** When cards have a thin border: always, or only in the light scheme (where a card needs an edge on the page). */
  border: 'always' | 'light';
  /** The title as typed, or in capitals with wide spacing. */
  titleCaps: boolean;
  /** A small accent dot before the title. */
  titleDot: boolean;
  /** The badge (stale, warning, critical) in a thin outline, or as plain text. */
  badgeOutline: boolean;
  ring: {
    /** Stroke width of the ring and its track. */
    stroke: number;
    /** 0: one smooth arc; more: the arc is cut into this many segments and the value fills whole ones. */
    segments: number;
    /** A soft glow under the value arc. */
    glow: boolean;
  };
  /** Under the chart line: a fading gradient, a flat tint, or nothing. */
  chartFill: 'gradient' | 'flat' | 'none';
  chartStroke: number;
  /** Weight of the big numbers. */
  numberWeight: '600' | '700';
  slider: {
    track: number;
    thumb: number;
    /** The thumb: outlined in the accent on the card color, or a plain disc in the text color. */
    thumbOutline: boolean;
  };
}

export interface WidgetStyle {
  id: WidgetStyleId;
  name: string;
  shape: WidgetShape;
  /** Colors on the dashboard screen; what is left out comes from the app's theme (constants/theme.ts). */
  colors?: Partial<Record<Scheme, Partial<ThemeTokens>>>;
}

export const WidgetStyles: Record<WidgetStyleId, WidgetStyle> = {
  basic: {
    id: 'basic',
    name: 'Basic',
    shape: {
      radius: 14,
      compactRadius: 10,
      border: 'light',
      titleCaps: false,
      titleDot: false,
      badgeOutline: false,
      ring: { stroke: 8, segments: 24, glow: false },
      chartFill: 'flat',
      chartStroke: 1.5,
      numberWeight: '600',
      slider: { track: 6, thumb: 20, thumbOutline: false },
    },
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    shape: {
      radius: 20,
      compactRadius: 14,
      border: 'always',
      titleCaps: true,
      titleDot: true,
      badgeOutline: true,
      ring: { stroke: 9, segments: 0, glow: true },
      chartFill: 'gradient',
      chartStroke: 2,
      numberWeight: '700',
      slider: { track: 10, thumb: 26, thumbOutline: true },
    },
    colors: {
      dark: { ...NeonNeutrals.dark, palette: schemePalette(NeonPalette, 'dark') },
      light: { ...NeonNeutrals.light, palette: schemePalette(NeonPalette, 'light') },
    },
  },
};


/**
 * The colors in use for a scheme: on a dashboard the widget style's own over the app's theme, elsewhere the app's
 * theme itself (style null). Shared by useTheme() and the theme tests.
 */
export function themeFor(scheme: Scheme, style: WidgetStyle | null): ThemeTokens {
  const colors = style?.colors?.[scheme];
  return colors ? { ...Themes[scheme], ...colors } : Themes[scheme];
}

export const DEFAULT_WIDGET_STYLE: WidgetStyleId = 'basic';

export function isWidgetStyleId(value: unknown): value is WidgetStyleId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WidgetStyles, value);
}

/** The style a dashboard names; Basic when it names none or one this app does not know (made by a newer panel). */
export function widgetStyle(id: string | undefined): WidgetStyle {
  return WidgetStyles[isWidgetStyleId(id) ? id : DEFAULT_WIDGET_STYLE];
}
