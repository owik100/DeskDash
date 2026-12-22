import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DIAL_GAP, dialLayout, dialNumbers, dialPoint, handAngles } from './clock-dial.ts';
import { zonedTime } from './clock-text.ts';

const at = (h: number, m: number, s = 0) => zonedTime(new Date(2026, 11, 15, h, m, s), undefined)!;

describe('handAngles', () => {
  it('points clockwise from 12, the hour hand on its way to the next hour', () => {
    assert.deepEqual(handAngles(at(0, 0), true), { hour: 0, minute: 0, second: 0 });
    assert.deepEqual(handAngles(at(15, 30), true), { hour: 105, minute: 180, second: 0 });
    assert.deepEqual(handAngles(at(3, 30), true), handAngles(at(15, 30), true));
  });

  it('moves the minute hand between minutes only with a second hand', () => {
    assert.equal(handAngles(at(9, 10, 30), true).minute, 63);
    assert.equal(handAngles(at(9, 10, 30), false).minute, 60);
  });
});

describe('dialPoint', () => {
  it('has 12 at the top and 3 at the right', () => {
    const round = (p: { x: number; y: number }) => [Math.round(p.x), Math.round(p.y)];
    assert.deepEqual(round(dialPoint(50, 40, 0)), [50, 10]);
    assert.deepEqual(round(dialPoint(50, 40, 90)), [90, 50]);
    assert.deepEqual(round(dialPoint(50, 40, 180)), [50, 90]);
  });
});

describe('dialNumbers', () => {
  it('are twelve, and four on a small dial', () => {
    assert.equal(dialNumbers(120).length, 12);
    assert.deepEqual(dialNumbers(70), [12, 3, 6, 9]);
  });
});

describe('dialLayout', () => {
  const lines = ['Tuesday, 15 December', 'Tue, 15 Dec', '15 Dec'];

  it('keeps the dial and the line inside the card, whatever its size', () => {
    for (const width of [60, 69, 142, 330, 700]) {
      for (const height of [31, 49, 78, 102, 240, 500]) {
        const look = dialLayout({ width, height }, lines);
        const label = `${width} × ${height}`;
        assert.ok(look.size <= width && look.size <= height, label);
        if (!look.line) continue;
        const text = look.line.length * 0.56 * look.lineSize;
        if (look.beside) assert.ok(look.size + DIAL_GAP.beside + text <= width, label);
        else assert.ok(look.size + DIAL_GAP.under + look.lineSize * 1.4 <= height + 1 && text <= width, label);
      }
    }
  });

  it('puts the date beside the dial on a wide, low card, and under it on a tall one', () => {
    const wide = dialLayout({ width: 330, height: 49 }, lines);
    assert.deepEqual([wide.beside, wide.size, wide.line], [true, 49, 'Tuesday, 15 December']);
    const tall = dialLayout({ width: 142, height: 240 }, lines);
    assert.deepEqual([tall.beside, tall.size, tall.line], [false, 142, 'Tue, 15 Dec']);
  });

  it('gives the dial all the room without a line, or when the card is too small for one', () => {
    assert.equal(dialLayout({ width: 142, height: 102 }, []).size, 102);
    assert.deepEqual(dialLayout({ width: 69, height: 49 }, lines), { size: 49, line: undefined, lineSize: 11, beside: false });
  });
});
