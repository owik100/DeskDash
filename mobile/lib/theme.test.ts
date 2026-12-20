import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Themes, type Scheme, type ThemeTokens } from '../constants/theme.ts';
import { WidgetStyles, themeFor, type WidgetStyleId } from '../constants/widget-styles.ts';

/** WCAG relative luminance of a #rrggbb color, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG contrast ratio of two #rrggbb colors, 1 to 21. */
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The colors a dashboard in this widget style shows in a scheme: the style's own over the app's theme. */
function dashboardTheme(style: WidgetStyleId, scheme: Scheme): ThemeTokens {
  return themeFor(scheme, WidgetStyles[style]);
}

const STYLES = Object.keys(WidgetStyles) as WidgetStyleId[];

describe('the light theme', () => {
  test('is white: a very light background and white cards, in every widget style', () => {
    for (const style of STYLES) {
      const light = dashboardTheme(style, 'light');
      const dark = dashboardTheme(style, 'dark');
      assert.equal(light.scheme, 'light', style);
      // The earlier light theme was a warm grey (#e7e6e3, luminance ~0.79) and looked dark; it must stay near white.
      assert.ok(luminance(light.bg) >= 0.85, `${style}: background ${light.bg} is not white enough`);
      assert.ok(luminance(light.card) >= 0.9, `${style}: cards ${light.card} are not white enough`);
      assert.ok(luminance(light.bg) - luminance(dark.bg) >= 0.6, `${style}: switching to light does not brighten the screen`);
      assert.ok(luminance(light.card) - luminance(dark.card) >= 0.6, `${style}: cards do not become light`);
    }
  });

  test('the settings and the other screens outside a dashboard use the same white light theme', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const outside = themeFor(scheme, null);
      assert.equal(outside, Themes[scheme]);
      assert.equal(outside.scheme, scheme);
    }
  });

  test('keeps the text readable on the background and on the cards', () => {
    for (const style of STYLES) {
      const light = dashboardTheme(style, 'light');
      for (const [name, surface] of [
        ['background', light.bg],
        ['card', light.card],
      ]) {
        assert.ok(contrast(light.text, surface) >= 4.5, `${style}: text on ${name} (${surface})`);
        assert.ok(contrast(light.muted, surface) >= 3, `${style}: muted text on ${name} (${surface})`);
      }
    }
  });
});
