import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  ALBUM_HEIGHT,
  ARTIST_HEIGHT,
  MEDIA_GAP,
  PROGRESS_HEIGHT,
  SLIDER_HEIGHT,
  SOURCE_HEIGHT,
  controlsWidth,
  mediaLayout,
  playSize,
  titleHeight,
  volumeButtonsWidth,
  type MediaLayout,
  type MediaLayoutWants,
} from './media-layout.ts';

// Cells (px) and the gap between them on two usual phones (393 × 852 and 412 × 915 points) in both profiles, as the
// app lays them out (the same phones as gauge-layout.test.ts, there given as rooms inside titled cards).
const phones = {
  'small portrait': { cell: [86, 79] },
  'large portrait': { cell: [91, 89.5] },
  'small landscape': { cell: [81.5, 70] },
  'large landscape': { cell: [98, 74] },
} as const;
type Phone = keyof typeof phones;
const GAP = 8;

/** The room inside a card of columns × rows cells, as cardInner gives it (widgets/widget-card.tsx). */
function room(phone: Phone, columns: number, rows: number, titled = false): [number, number] {
  const [w, h] = phones[phone].cell;
  const width = columns * w + (columns - 1) * GAP;
  const height = rows * h + (rows - 1) * GAP;
  const compact = Math.min(width, height) < 120;
  const padding = compact ? 8 : 14;
  const header = titled ? (compact ? 18 : 24) : 0;
  return [width - 2 * padding, height - 2 * padding - header];
}

const all: MediaLayoutWants = { timed: true, volume: true, source: true };
const at = (phone: Phone, columns: number, rows: number, wants = all, titled = false) =>
  mediaLayout(...room(phone, columns, rows, titled), wants);
const everyPhone = Object.keys(phones) as Phone[];

/** The height the layout takes: what the widget draws, with the gaps. */
function usedHeight(layout: MediaLayout): number {
  const controls = playSize(layout.button);
  if (layout.mode !== 'stack') return controls;
  const parts = [
    layout.lines >= 1 ? titleHeight(layout.titleSize) : 0,
    layout.lines >= 2 ? ARTIST_HEIGHT : 0,
    layout.lines >= 3 ? ALBUM_HEIGHT : 0,
    layout.source ? SOURCE_HEIGHT : 0,
    layout.progress ? PROGRESS_HEIGHT : 0,
    layout.volume === 'slider' ? SLIDER_HEIGHT : 0,
  ].filter(h => h > 0);
  return controls + parts.reduce((sum, h) => sum + h + MEDIA_GAP, 0);
}

describe('mediaLayout', () => {
  test('1 × 1 and 1 × 2: only play/pause, as big as the card allows', () => {
    for (const phone of everyPhone) {
      for (const rows of [1, 2]) {
        const [width, height] = room(phone, 1, rows);
        const layout = mediaLayout(width, height, all);
        assert.equal(layout.mode, 'play', `${phone} 1×${rows}`);
        assert.ok(playSize(layout.button) <= Math.min(width, height), `${phone} 1×${rows}: fits`);
        assert.ok(playSize(layout.button) >= 40, `${phone} 1×${rows}: big enough to hit`);
      }
    }
  });

  test('2 × 1: prev, play and next with the title over them', () => {
    for (const phone of everyPhone) {
      const layout = at(phone, 2, 1);
      assert.equal(layout.mode, 'stack', phone);
      assert.equal(layout.lines, 1, phone);
    }
  });

  test('3 × 1 and 4 × 1: title and artist beside the controls', () => {
    for (const phone of everyPhone) {
      for (const columns of [3, 4]) {
        const layout = at(phone, columns, 1);
        assert.equal(layout.mode, 'beside', `${phone} ${columns}×1`);
        assert.equal(layout.lines, 2, `${phone} ${columns}×1`);
      }
    }
  });

  test('2 × 2: title, artist and the source over the controls', () => {
    for (const phone of everyPhone) {
      const layout = at(phone, 2, 2);
      assert.equal(layout.mode, 'stack', phone);
      assert.ok(layout.lines >= 2, phone);
      assert.equal(layout.source, true, phone);
      assert.equal(layout.volume, 'none', `${phone}: too narrow for the volume`);
    }
  });

  test('4 × 2: the volume − and + beside the controls, and the progress bar', () => {
    for (const phone of everyPhone) {
      const layout = at(phone, 4, 2);
      assert.equal(layout.volume, 'buttons', phone);
      assert.equal(layout.source, true, phone);
      if (phone !== 'small landscape') assert.equal(layout.progress, true, phone);
    }
  });

  test('4 × 3 and bigger: everything, the volume as a slider, a bigger title', () => {
    for (const phone of everyPhone) {
      for (const rows of [3, 4]) {
        const layout = at(phone, 4, rows);
        assert.equal(layout.volume, 'slider', `${phone} 4×${rows}`);
        assert.equal(layout.progress, true, `${phone} 4×${rows}`);
        assert.equal(layout.source, true, `${phone} 4×${rows}`);
        assert.ok(layout.titleSize > at(phone, 2, 2).titleSize, `${phone} 4×${rows}`);
      }
      assert.equal(at(phone, 4, 4).lines, 3, `${phone}: and the album`);
    }
  });

  test('what is drawn always fits, at every size, with and without a title', () => {
    for (const phone of everyPhone) {
      for (let columns = 1; columns <= 4; columns++) {
        for (let rows = 1; rows <= 4; rows++) {
          for (const titled of [false, true]) {
            const [width, height] = room(phone, columns, rows, titled);
            const layout = mediaLayout(width, height, all);
            const name = `${phone} ${columns}×${rows}${titled ? ' titled' : ''}`;
            assert.ok(usedHeight(layout) <= height, `${name}: ${usedHeight(layout)} > ${height}`);
            const volume = layout.volume === 'buttons' ? 2 * (volumeButtonsWidth(layout.button) + 6) : 0;
            const width_ = layout.mode === 'play' ? playSize(layout.button) : controlsWidth(layout.button) + volume;
            assert.ok(width_ <= width, `${name}: ${width_} > ${width}`);
          }
        }
      }
    }
  });

  test('left out what the widget does not have: no bar without a length, no volume without a volume, no source when off', () => {
    for (const phone of everyPhone) {
      for (const [columns, rows] of [[2, 2], [4, 2], [4, 3], [4, 4]] as const) {
        assert.equal(at(phone, columns, rows, { ...all, timed: false }).progress, false);
        assert.equal(at(phone, columns, rows, { ...all, volume: false }).volume, 'none');
        assert.equal(at(phone, columns, rows, { ...all, source: false }).source, false);
      }
    }
  });

  test('room left by what is not there goes to the next things on the list', () => {
    // Without the volume slider a 4 × 3 card on a small landscape phone has room for the album.
    assert.equal(at('small landscape', 4, 3).lines, 2);
    assert.equal(at('small landscape', 4, 3, { ...all, volume: false }).lines, 3);
  });
});
