import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BUTTON_GAP, TIME_LINE, timeCard, timeWidth } from './time-card.ts';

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
