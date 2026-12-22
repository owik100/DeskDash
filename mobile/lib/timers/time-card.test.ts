import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BUTTON_GAP,
  PICTURE_GAP,
  READY_ASIDE,
  READY_GAP,
  READY_HEIGHT,
  TIME_LINE,
  alertHasPicture,
  cornerSize,
  readyTimes,
  timeCard,
  timeCardWithRow,
  timeWidth,
  withPicture,
} from './time-card.ts';

describe('timeCard', () => {
  it('keeps the time and the buttons inside the card, whatever its size', () => {
    for (const width of [60, 69, 142, 160, 330, 700]) {
      for (const height of [31, 37, 49, 78, 102, 240, 500]) {
        for (const text of ['00:00', '00:00.0', '0:00:00']) {
          const card = timeCard({ width, height }, text, 3);
          const label = `${width} × ${height} ${text} ${JSON.stringify(card)}`;
          const time = card.size * timeWidth(text);
          const row = card.buttons * card.button + (card.buttons - 1) * BUTTON_GAP;
          assert.ok(card.free >= 0, label);
          if (card.size <= 10) continue;
          if (card.place === 'right') {
            assert.ok(time + row + BUTTON_GAP <= width && Math.max(card.button, card.size * TIME_LINE) <= height + 1, label);
          } else {
            assert.ok(Math.max(time, row) <= width, label);
            const used = card.size * TIME_LINE + (card.buttons ? card.button + BUTTON_GAP : 0) + card.free;
            assert.ok(used <= height + 1, label);
          }
        }
      }
    }
  });

  it('puts the buttons under the time on 2 × 2, one at its right on 2 × 1, and none on 1 × 1', () => {
    const at = (width: number, height: number) => {
      const { place, buttons } = timeCard({ width, height }, '00:00', 3);
      return [place, buttons];
    };
    assert.deepEqual(at(142, 102), ['under', 3]);
    assert.deepEqual(at(158, 49), ['right', 1]);
    assert.deepEqual(at(330, 49), ['right', 3]);
    assert.deepEqual(at(69, 49), ['none', 0]);
  });

  it('leaves room under a tall card', () => {
    assert.ok(timeCard({ width: 142, height: 240 }, '00:00.0', 3).free > 60);
  });
});

describe('timeCardWithRow', () => {
  const ROW = 18;
  const rows = (width: number, height: number) => {
    const card = timeCardWithRow({ width, height }, '00:00.0', 3, ROW);
    return card.place === 'under' ? Math.floor(card.free / ROW) : 0;
  };

  it('keeps a lap on a 3 x 2 card as on a 2 x 2 one', () => {
    assert.equal(rows(150, 110), 1);
    assert.equal(rows(243, 110), 1);
  });

  it('a wider or a taller card never loses the row a smaller one has', () => {
    for (let height = 60; height <= 320; height += 2) {
      for (let width = 120; width <= 360; width += 3) {
        if (rows(width, height) === 0) continue;
        assert.ok(rows(width + 3, height) > 0, `wider than ${width} x ${height}`);
        assert.ok(rows(width, height + 2) > 0, `taller than ${width} x ${height}`);
      }
    }
  });

  it('never needs more height than there is', () => {
    for (const [width, height] of [[150, 110], [243, 110], [243, 183], [150, 86]]) {
      const card = timeCardWithRow({ width, height }, '00:00.0', 3, ROW);
      assert.ok(Math.round(card.size * TIME_LINE) + BUTTON_GAP + card.button + card.free <= height, `${width} x ${height}`);
    }
  });
});

describe('readyTimes', () => {
  it('fit beside the time and cost no button, whatever the size', () => {
    for (const widest of ['00:00', '0:00:00', '00:00:00']) {
      for (const count of [1, 2, 3, 4]) {
        for (let width = 60; width <= 800; width += 7) {
          for (let height = 30; height <= 300; height += 7) {
            const room = { width, height };
            const ready = readyTimes(room, count, widest, 3);
            const name = `${count} on ${width} x ${height}, ${widest}: ${JSON.stringify(ready)}`;
            if (count < 2) assert.equal(ready.place, 'none', name);
            if (ready.place === 'none') assert.equal(ready.room, room, name);
            if (ready.place === 'under') assert.equal(ready.room.height + READY_HEIGHT + BUTTON_GAP, height, name);
            if (ready.place !== 'beside') continue;
            const columns = (ready.width + READY_GAP) / (ready.button + READY_GAP);
            const rows = Math.ceil(count / columns);
            assert.ok(Number.isInteger(columns) && rows * READY_HEIGHT + (rows - 1) * READY_GAP <= height, name);
            assert.equal(ready.room.width + READY_ASIDE + ready.width, width, name);
            const card = timeCard(ready.room, widest, 3);
            assert.ok(card.buttons === 3 && card.size >= 24, name);
          }
        }
      }
    }
  });

  it('are on the same cards of a narrow phone and of a wide one, with the picture', () => {
    // 2 x 2, 3 x 2 and 4 x 2, also with a title or extra data, 4 x 1, and a tall one.
    for (const [from, to, height, place] of [[143, 180, 110, 'none'], [226, 270, 110, 'beside'], [226, 270, 86, 'beside'], [316, 370, 110, 'beside'], [316, 370, 86, 'beside'], [316, 370, 49, 'none'], [143, 180, 183, 'under'], [316, 370, 183, 'under']] as const) {
      for (const count of [2, 3, 4]) {
        for (let width = from; width <= to; width++) {
          const ready = readyTimes({ width, height }, count, '00:00', 3);
          const name = `${count} on ${width} x ${height}`;
          assert.equal(ready.place, place, name);
          if (place === 'beside') assert.ok(withPicture(ready.room, timeCard(ready.room, '00:00', 3), '00:00').picture > 0, name);
        }
      }
    }
  });
});

describe('alertHasPicture', () => {
  it('has one on the usual phones, not on a very narrow one', () => {
    // The screen without the edges around the message and inside it.
    const has = (screen: number, ...buttons: string[]) => alertHasPicture(Math.min(480, screen - 24) - 28, buttons, 8);
    for (const screen of [360, 393, 412, 800]) assert.ok(has(screen, '+1 min', 'Stop') && has(screen, 'Later', 'Done'), String(screen));
    assert.ok(!has(320, '+1 min', 'Stop'));
  });
});

describe('cornerSize', () => {
  const LINE = 16;
  const TEXT = 118;
  const at = (width: number, height: number) => {
    const card = timeCard({ width, height: height - LINE }, '00:00', 3);
    return { card, size: cornerSize({ width, height }, card, '00:00', LINE, TEXT) };
  };

  it('is big enough for a face on the usual cards, and bigger where there is room', () => {
    for (const [width, height] of [[150, 110], [150, 86], [243, 110], [336, 110], [150, 183]]) {
      assert.ok(at(width, height).size >= 18, `${width} x ${height}: ${at(width, height).size}`);
    }
    assert.equal(at(336, 110).size, 44);
  });

  it('stays off the text, the digits and the buttons', () => {
    for (let width = 145; width <= 700; width += 5) {
      for (let height = 86; height <= 400; height += 7) {
        const { card, size } = at(width, height);
        if (card.place !== 'under') continue;
        const name = `${width} x ${height}: ${size}`;
        assert.ok(size > 0 && size + TEXT < width, name);
        const digitsTop = LINE + card.free / 2 + card.size * 0.15;
        const digitsRight = (width + card.size * timeWidth('00:00')) / 2;
        assert.ok(size <= digitsTop + 1 || width - size >= digitsRight, name);
        assert.ok(size <= LINE + card.free / 2 + card.size * TIME_LINE + BUTTON_GAP, name);
      }
    }
  });
});

describe('withPicture', () => {
  it('fits, and costs no button and no room for a row', () => {
    for (const widest of ['00:00', '00:00.0', '00:00:00']) {
      for (let width = 60; width <= 700; width += 7) {
        for (let height = 40; height <= 400; height += 7) {
          const room = { width, height };
          const plain = timeCard(room, widest, 3);
          const { card, picture } = withPicture(room, plain, widest);
          const name = `${widest} on ${width} x ${height}: ${picture}`;
          assert.deepEqual([card.place, card.buttons, card.button], [plain.place, plain.buttons, plain.button], name);
          assert.ok(card.free >= plain.free, name);
          if (picture === 0) {
            assert.equal(card, plain, name);
            continue;
          }
          const line = Math.round(card.size * TIME_LINE);
          const time = card.size * timeWidth(widest);
          if (card.place === 'none') {
            assert.ok(picture + PICTURE_GAP + line <= height && picture <= width, name);
          } else {
            const buttons = card.place === 'right' ? card.buttons * (card.button + BUTTON_GAP) : 0;
            assert.ok(picture + PICTURE_GAP + time + buttons <= width + 0.01, name);
            assert.ok(picture <= line, name);
          }
        }
      }
    }
  });

  it('is there on the same cards of a narrow phone and of a wide one', () => {
    for (const widest of ['00:00', '00:00.0']) {
      const has = (width: number, height: number) => {
        const room = { width, height };
        return withPicture(room, timeCard(room, widest, 3), widest).picture > 0;
      };
      for (const [from, to, height, there] of [[143, 180, 110, true], [143, 180, 86, true], [226, 270, 110, true], [316, 370, 49, true], [143, 180, 49, false], [60, 85, 49, false]] as const) {
        for (let width = from; width <= to; width++) assert.equal(has(width, height), there, `${widest} on ${width} x ${height}`);
      }
    }
  });
});
