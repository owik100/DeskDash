import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  COVER_GAP,
  coverSquare,
  ALBUM_HEIGHT,
  ARTIST_HEIGHT,
  MEDIA_GAP,
  PROGRESS_HEIGHT,
  SOURCE_HEIGHT,
  controlsRowHeight,
  controlsWidth,
  mediaLayout,
  playSize,
  scaled,
  textScale,
  titleHeight,
  volumeButtonSize,
  sliderBesideWidth,
  volumeButtonsWidth,
  type MediaLayout,
  type MediaLayoutWants,
} from './media-layout.ts';
import { PREVIEW_GAP, PREVIEW_PADDING, previewGrid } from './preview-geometry.ts';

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

/**
 * The editor's preview (web/admin/src/editor/PhonePreview.tsx, mobile/lib/preview-geometry.ts), matched to a Xiaomi
 * Mi 9T (393 × 852 points) in both profiles.
 */
function editorRoom(landscape: boolean, columns: number, rows: number): [number, number] {
  const grid = previewGrid(landscape, landscape ? 8 : 4, landscape ? 4 : 8);
  const width = columns * grid.cellWidth + (columns - 1) * PREVIEW_GAP;
  const height = rows * grid.rowHeight + (rows - 1) * PREVIEW_GAP;
  const padding = Math.min(width, height) < 120 ? 8 : 14;
  return [width - 2 * padding, height - 2 * padding];
}

/** The editor's preview rooms are the Mi 9T's rooms, so widgets choose the same parts in both. */
function mi9tRoom(landscape: boolean, columns: number, rows: number): [number, number] {
  const [cellWidth, cellHeight] = landscape ? [96.5, 75.25] : [86.25, 91];
  const width = columns * cellWidth + (columns - 1) * GAP;
  const height = rows * cellHeight + (rows - 1) * GAP;
  const compact = Math.min(width, height) < 120;
  const padding = compact ? 8 : 14;
  return [width - 2 * padding, height - 2 * padding];
}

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
  if (layout.mode !== 'stack') return controlsRowHeight(layout);
  const controls = controlsRowHeight(layout);
  const s = layout.textScale;
  const parts = [
    layout.lines >= 1 ? scaled(titleHeight(layout.titleSize), s) : 0,
    layout.lines >= 2 ? scaled(ARTIST_HEIGHT, s) : 0,
    layout.lines >= 3 ? scaled(ALBUM_HEIGHT, s) : 0,
    layout.source ? scaled(SOURCE_HEIGHT, s) : 0,
    layout.progress ? scaled(PROGRESS_HEIGHT, s) : 0,
  ].filter(h => h > 0);
  return controls + parts.reduce((sum, h) => sum + h + MEDIA_GAP, 0);
}

describe('mediaLayout', () => {
  test('the editor preview has the Mi 9T’s card sizes in both profiles', () => {
    for (const landscape of [false, true]) {
      for (const [columns, rows] of [[1, 1], [2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [5, 2], [2, 5], [4, 4]] as const) {
        const editor = editorRoom(landscape, columns, rows);
        const phone = mi9tRoom(landscape, columns, rows);
        assert.ok(Math.abs(editor[0] - phone[0]) <= 1, `${landscape ? 'landscape' : 'portrait'} ${columns}×${rows}: width ${editor[0]} vs ${phone[0]}`);
        assert.ok(Math.abs(editor[1] - phone[1]) <= 1, `${landscape ? 'landscape' : 'portrait'} ${columns}×${rows}: height ${editor[1]} vs ${phone[1]}`);
      }
    }
  });

  test('the small square cover goes on top on the Mi 9T where the editor puts it there too (2 × 3, 2 × 2, 3 × 3 landscape)', () => {
    const side = (landscape: boolean, columns: number, rows: number, roomOf: typeof editorRoom) => {
      const [width, height] = roomOf(landscape, columns, rows);
      return coverSquare(width, height)?.side;
    };
    for (const [landscape, columns, rows] of [[false, 2, 3], [true, 2, 2], [true, 3, 3]] as const) {
      assert.equal(side(landscape, columns, rows, editorRoom), 'top', `${landscape ? 'landscape' : 'portrait'} ${columns}×${rows}`);
      assert.equal(side(landscape, columns, rows, mi9tRoom), 'top', `Mi 9T ${landscape ? 'landscape' : 'portrait'} ${columns}×${rows}`);
    }
  });

  test('follows the text size of the phone up to 1.3 times, and down to 0.85', () => {
    assert.equal(textScale(1), 1);
    assert.equal(textScale(1.15), 1.15);
    assert.equal(textScale(2), 1.3);
    assert.equal(textScale(0.5), 0.85);
    assert.equal(textScale(Number.NaN), 1);
  });

  test('bigger text: the same card shows fewer lines, never more', () => {
    for (const phone of everyPhone) {
      for (const [columns, rows] of [[2, 1], [3, 1], [2, 2], [4, 2], [4, 3]] as const) {
        // Without the volume: when bigger text pushes the slider out, the album may take its smaller room.
        const normal = at(phone, columns, rows, { ...all, volume: false });
        const big = at(phone, columns, rows, { ...all, volume: false, fontScale: 1.3 });
        assert.ok(big.lines <= normal.lines, `${phone} ${columns}×${rows}`);
        assert.equal(big.textScale, 1.3);
      }
    }
  });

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

  test('4 × 2: the volume slider beside the controls, and the progress bar', () => {
    for (const phone of everyPhone) {
      const layout = at(phone, 4, 2);
      assert.equal(layout.volume, 'slider', phone);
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

  test('the volume is the same in the editor as on the phones: − and + on 3 columns, the slider from 4 columns at any height', () => {
    const expected = (columns: number) => (columns >= 4 ? 'slider' : 'buttons');
    const sizes = [[3, 2], [4, 2], [3, 3], [4, 3], [3, 4], [4, 4]] as const;
    // Only on its side a phone has more than 4 columns.
    const wide = [[5, 2], [6, 2], [8, 2], [6, 3], [8, 4]] as const;
    for (const landscape of [false, true]) {
      for (const [c, r] of landscape ? [...sizes, ...wide] : sizes) {
        assert.equal(mediaLayout(...editorRoom(landscape, c, r), all).volume, expected(c), `editor ${landscape} ${c}×${r}`);
      }
    }
    for (const phone of everyPhone) {
      for (const [c, r] of phone.endsWith('landscape') ? [...sizes, ...wide] : sizes) assert.equal(at(phone, c, r).volume, expected(c), `${phone} ${c}×${r}`);
    }
  });

  test('a wide and low card (6 × 2 on its side): the slider, no longer than it is of use, the controls in the middle of the rest', () => {
    for (const phone of ['small landscape', 'large landscape'] as const) {
      const [width] = room(phone, 6, 2);
      const layout = at(phone, 6, 2);
      assert.equal(layout.volume, 'slider', phone);
      assert.equal(sliderBesideWidth(width, layout.button), 240, phone);
    }
  });

  test('the volume is always beside the controls: they stay at the bottom, and the volume costs no line of text', () => {
    for (const phone of everyPhone) {
      for (const [c, r] of [[3, 3], [4, 3], [4, 4]] as const) {
        const none = at(phone, c, r, { ...all, volume: false });
        const withVolume = at(phone, c, r);
        assert.equal(withVolume.lines, none.lines, `${phone} ${c}×${r}`);
        assert.equal(withVolume.progress, none.progress, `${phone} ${c}×${r}`);
      }
    }
  });

  test('volume as − and +: never the slider, beside the controls from 3 columns', () => {
    const buttons = { ...all, volumeAs: 'buttons' } as const;
    for (const phone of everyPhone) {
      for (const [columns, rows] of [[4, 2], [3, 3], [4, 3], [3, 4], [4, 4]] as const) {
        assert.equal(at(phone, columns, rows, buttons).volume, 'buttons', `${phone} ${columns}×${rows}`);
      }
    }
    for (const landscape of [false, true]) {
      for (const [columns, rows] of [[3, 3], [4, 3], [4, 4]] as const) {
        assert.equal(mediaLayout(...editorRoom(landscape, columns, rows), buttons).volume, 'buttons', `editor ${columns}×${rows}`);
      }
    }
  });

  test('the small square cover: at the left on a wide card, on top on a tall one, none on a 1 × 1', () => {
    for (const phone of everyPhone) {
      assert.equal(coverSquare(...room(phone, 1, 1)), null, `${phone} 1×1`);
      assert.equal(coverSquare(...room(phone, 4, 1))?.side, 'left', `${phone} 4×1`);
      assert.equal(coverSquare(...room(phone, 2, 1))?.side, 'left', `${phone} 2×1: smaller, beside the controls`);
      assert.equal(coverSquare(...room(phone, 4, 2))?.side, 'left', `${phone} 4×2`);
      assert.equal(coverSquare(...room(phone, 2, 4))?.side, 'top', `${phone} 2×4`);
    }
  });

  test('the editor preview shows the progress bar on a 3 × 2 card with the small square cover, as the phones do', () => {
    for (const landscape of [false, true]) {
      const [width, height] = editorRoom(landscape, 3, 2);
      const cover = coverSquare(width, height)!;
      const layout = mediaLayout(cover.restWidth, cover.restHeight, all);
      assert.ok(layout.lines >= 2, `editor ${landscape ? 'landscape' : 'portrait'}: ${layout.lines} lines`);
      assert.equal(layout.progress, true, `editor ${landscape ? 'landscape' : 'portrait'}`);
    }
  });

  test('a wider card keeps the track title: 3 × 1 with the small square cover shows it when 2 × 1 does', () => {
    for (const phone of everyPhone) {
      for (const titled of [false, true]) {
        const layout = (columns: 2 | 3) => {
          const [width, height] = room(phone, columns, 1, titled);
          const cover = coverSquare(width, height);
          const [restWidth, restHeight] = cover ? [cover.restWidth, cover.restHeight] : [width, height];
          return mediaLayout(restWidth, restHeight, all);
        };
        const narrow = layout(2);
        const wide = layout(3);
        if (narrow.lines > 0) {
          assert.ok(wide.lines > 0, `${phone}${titled ? ' titled' : ''}: 2 × 1 has the title, 3 × 1 has ${wide.lines} lines`);
        }
      }
    }
    // Large phones: 2 × 1 (titled) and 3 × 1 used to raise the title to 15 px and drop it; it stays at 13 px.
    const [width, height] = room('large portrait', 3, 1, true);
    const cover = coverSquare(width, height)!;
    const layout = mediaLayout(cover.restWidth, cover.restHeight, all);
    assert.equal(layout.lines, 1);
    assert.equal(layout.titleSize, 13);
  });

  test('the editor preview shows the progress bar on a 5 × 2 landscape card, as the large phone does', () => {
    for (const square of [false, true]) {
      const [width, height] = editorRoom(true, 5, 2);
      const cover = square ? coverSquare(width, height) : null;
      const [restWidth, restHeight] = cover ? [cover.restWidth, cover.restHeight] : [width, height];
      const layout = mediaLayout(restWidth, restHeight, all);
      assert.equal(layout.progress, true, square ? 'with the small square cover' : 'without the cover square');
    }
    const [width, height] = editorRoom(true, 5, 2);
    const layout = mediaLayout(width, height, all);
    assert.equal(layout.lines, 2);
    assert.equal(layout.source, true);
  });

  test('a wider low card keeps the volume: 4 × 1 with the small square cover does not drop the − and + that 3 × 1 shows', () => {
    const check = (name: string, narrow: MediaLayout, wide: MediaLayout) => {
      if (narrow.volume !== 'none') {
        assert.notEqual(wide.volume, 'none', `${name}: 3 × 1 shows ${narrow.volume}, 4 × 1 lost it`);
      }
    };
    for (const phone of everyPhone) {
      for (const titled of [false, true]) {
        const layout = (columns: 3 | 4) => {
          const [width, height] = room(phone, columns, 1, titled);
          const cover = coverSquare(width, height);
          const [restWidth, restHeight] = cover ? [cover.restWidth, cover.restHeight] : [width, height];
          return mediaLayout(restWidth, restHeight, all);
        };
        check(`${phone}${titled ? ' titled' : ''}`, layout(3), layout(4));
      }
    }
    for (const landscape of [false, true]) {
      const layout = (columns: 3 | 4) => {
        const [width, height] = editorRoom(landscape, columns, 1);
        const cover = coverSquare(width, height);
        const [restWidth, restHeight] = cover ? [cover.restWidth, cover.restHeight] : [width, height];
        return mediaLayout(restWidth, restHeight, all);
      };
      check(`editor ${landscape ? 'landscape' : 'portrait'}`, layout(3), layout(4));
    }
    // The landscape editor with the small square cover: − and + stay beside the controls on 4 × 1, as on 3 × 1.
    const [width, height] = editorRoom(true, 4, 1);
    const cover = coverSquare(width, height)!;
    const wide = mediaLayout(cover.restWidth, cover.restHeight, all);
    assert.equal(wide.mode, 'beside');
    assert.equal(wide.volume, 'buttons');
  });

  test('the small square cover and what is beside it fit, and the controls keep their row', () => {
    const rooms: [string, number, number][] = [];
    for (const phone of everyPhone) {
      for (let columns = 1; columns <= 4; columns++) {
        for (let rows = 1; rows <= 4; rows++) {
          for (const titled of [false, true]) rooms.push([`${phone} ${columns}×${rows}${titled ? ' titled' : ''}`, ...room(phone, columns, rows, titled)]);
        }
      }
    }
    for (const landscape of [false, true]) {
      for (const [columns, rows] of [[2, 2], [4, 2], [3, 3], [4, 3], [3, 4], [4, 4]] as const) rooms.push([`editor ${landscape} ${columns}×${rows}`, ...editorRoom(landscape, columns, rows)]);
    }
    for (const [name, width, height] of rooms) {
      const cover = coverSquare(width, height);
      if (cover === null) continue;
      if (cover.side === 'left') {
        assert.ok(cover.size <= height && cover.size + COVER_GAP + cover.restWidth <= width + 0.01, name);
      } else {
        assert.ok(cover.size <= width && cover.size + COVER_GAP + cover.restHeight <= height + 0.01, name);
      }
      assert.notEqual(mediaLayout(cover.restWidth, cover.restHeight, all).mode, 'play', `${name}: previous and next stay`);
    }
  });

  test('what is drawn always fits, at every size, with and without a title, at any text size of the phone', () => {
    for (const phone of everyPhone) {
      for (let columns = 1; columns <= 4; columns++) {
        for (let rows = 1; rows <= 4; rows++) {
          for (const [titled, fontScale, volumeAs] of [[false, 1, 'slider'], [true, 1, 'slider'], [false, 1.3, 'slider'], [true, 1.3, 'slider'], [false, 2, 'slider'], [false, 1, 'buttons'], [true, 1.3, 'buttons']] as const) {
            const [width, height] = room(phone, columns, rows, titled);
            const layout = mediaLayout(width, height, { ...all, fontScale, volumeAs });
            const name = `${phone} ${columns}×${rows}${titled ? ' titled' : ''} text ×${fontScale}`;
            if (layout.mode === 'beside') {
              const text = scaled(titleHeight(layout.titleSize), layout.textScale) + (layout.lines === 2 ? scaled(ARTIST_HEIGHT, layout.textScale) : 0);
              assert.ok(text <= height, `${name}: text ${text} > ${height}`);
            }
            assert.ok(usedHeight(layout) <= height, `${name}: ${usedHeight(layout)} > ${height}`);
            const volume = layout.volume === 'buttons' ? volumeButtonsWidth(layout.button) + 2 * 6 : 0;
            const width_ = layout.mode === 'play' ? playSize(layout.button) : controlsWidth(layout.button) + volume;
            assert.ok(width_ <= width, `${name}: ${width_} > ${width}`);
            if (layout.volume === 'slider') {
              const slider = sliderBesideWidth(width, layout.button);
              assert.ok(slider >= 150 && controlsWidth(layout.button) + 12 + slider <= width, `${name}: a slider of use, beside the controls`);
            }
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
    // Without the app's name a 4 × 2 card on a small landscape phone has room for the time.
    assert.equal(at('small landscape', 4, 2).progress, false);
    assert.equal(at('small landscape', 4, 2, { ...all, source: false }).progress, true);
  });
});
