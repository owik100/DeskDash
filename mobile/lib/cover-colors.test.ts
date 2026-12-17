import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DARK_MAX_LIGHTNESS,
  DARK_TEXT,
  LIGHT_TEXT,
  MIN_MUTED_CONTRAST,
  MIN_TEXT_CONTRAST,
  contrast,
  coverCard,
  coverShade,
  parseHex,
  toHex,
  toHsl,
} from './cover-colors.ts';

/** Colors all around: every 15° of hue at several saturations and lightnesses, and greys from black to white. */
function manyColors(): string[] {
  const colors: string[] = [];
  for (let v = 0; v <= 255; v += 17) colors.push(toHex([v, v, v]));
  for (let r = 0; r <= 255; r += 51) {
    for (let g = 0; g <= 255; g += 51) {
      for (let b = 0; b <= 255; b += 51) colors.push(toHex([r, g, b]));
    }
  }
  return colors;
}

const hueOf = (hex: string) => toHsl(parseHex(hex)!)[0];
const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

describe('coverCard', () => {
  test('the text reads on the card for every color, in both themes: 4.5:1, the muted text 3:1', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const color of manyColors()) {
        const card = coverCard(color, scheme)!;
        assert.ok(contrast(card.text, card.background) >= MIN_TEXT_CONTRAST, `${scheme} ${color}: text on ${card.background}`);
        assert.ok(contrast(card.muted, card.background) >= MIN_MUTED_CONTRAST, `${scheme} ${color}: muted on ${card.background}`);
      }
    }
  });

  test('the card keeps the hue of the cover', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const color of ['#c81e1e', '#2f6f62', '#1e3cb4', '#e8b04b', '#7a3b5c', '#6ec1c9', '#9be15d']) {
        const card = coverCard(color, scheme)!;
        assert.ok(hueDistance(hueOf(card.background), hueOf(color)) <= 4, `${scheme} ${color} → ${card.background}`);
      }
    }
  });

  test('the dark theme: white text on a card no lighter than a dark shade', () => {
    for (const color of manyColors()) {
      const card = coverCard(color, 'dark')!;
      assert.equal(card.text, LIGHT_TEXT, color);
      assert.ok(toHsl(parseHex(card.background)!)[2] <= DARK_MAX_LIGHTNESS + 0.01, `${color} → ${card.background}`);
    }
  });

  test('the light theme: a color that reads already stays as it is; a light one gets dark text', () => {
    assert.equal(coverCard('#2f6f62', 'light')?.background, '#2f6f62');
    assert.equal(coverCard('#2f6f62', 'light')?.text, LIGHT_TEXT);
    const pastel = coverCard('#f4d9a8', 'light')!;
    assert.equal(pastel.text, DARK_TEXT);
    assert.equal(pastel.background, '#f4d9a8');
  });

  test('a color between, with neither text reading well enough: the card moves away from the text', () => {
    // Mid orange: white reads under 4.5:1 on it, so it gets lighter for dark text or darker for white.
    const card = coverCard('#e07b00', 'light')!;
    assert.notEqual(card.background, '#e07b00');
    assert.ok(contrast(card.text, card.background) >= MIN_TEXT_CONTRAST);
  });

  test('not a #rrggbb color: null', () => {
    for (const color of ['', 'red', '#fff', '#12345g', '#1234567']) assert.equal(coverCard(color, 'light'), null, color);
  });
});

describe('coverShade', () => {
  test('dark, so white text reads over it, in the hue of the cover', () => {
    for (const color of ['#c81e1e', '#2f6f62', '#e8b04b', '#f4d9a8', '#ffffff', '#000000']) {
      const shade = coverShade(color)!;
      assert.ok(contrast(LIGHT_TEXT, shade) >= 14, `${color} → ${shade}`);
      if (toHsl(parseHex(color)!)[1] > 0.2) assert.ok(hueDistance(hueOf(shade), hueOf(color)) <= 6, `${color} → ${shade}`);
    }
    assert.equal(coverShade('nope'), null);
  });
});
