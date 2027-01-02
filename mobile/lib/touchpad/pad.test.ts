import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { MouseStep } from '../protocol/types';
import { BUTTON_GAP, padLayout, zoneAt } from './layout.ts';
import { createPad, type Pad, type PadTouch } from './pad.ts';

/** A clock of its own: what waits runs when the time comes. */
let now = 0;
let works: { at: number; work: () => void }[] = [];
const after = (ms: number, work: () => void) => {
  const entry = { at: now + ms, work };
  works.push(entry);
  return () => {
    works = works.filter(w => w !== entry);
  };
};
const wait = (ms: number) => {
  now += ms;
  const due = works.filter(w => w.at <= now);
  works = works.filter(w => w.at > now);
  due.forEach(w => w.work());
};

const layout = padLayout({ width: 300, height: 200 }, true);
let steps: MouseStep[] = [];
let pad: Pad;
const touch = (...touches: [id: number, x: number, y: number][]) => pad.touch(touches.map(([id, x, y]): PadTouch => ({ id, x, y })), now);
const tap = (...touches: [id: number, x: number, y: number][]) => {
  touch(...touches);
  wait(50);
  touch();
};
/** "press left", "release left", "move", "scroll": moves one after another as one. */
const done = () => steps.map(s => ('button' in s ? `${s.do} ${s.button}` : s.do)).filter((s, i, all) => s !== all[i - 1] || s.includes(' '));
const way = (what: 'move' | 'scroll') => steps.reduce((sum, s) => (s.do === what ? { x: sum.x + s.x, y: sum.y + s.y } : sum), { x: 0, y: 0 });
/** Moves the fingers by this much in small steps, 10 ms each. */
const drag = (from: [id: number, x: number, y: number][], dx: number, dy: number, count = 10) => {
  for (let i = 1; i <= count; i++) {
    wait(10);
    touch(...from.map(([id, x, y]): [number, number, number] => [id, x + (dx * i) / count, y + (dy * i) / count]));
  }
};

beforeEach(() => {
  now = 1000;
  works = [];
  steps = [];
  pad = createPad({ zoneAt: (x, y) => zoneAt(layout, 300, x, y), speed: 1, onStep: step => steps.push(step), after });
});

describe('the pad', () => {
  it('moves the pointer with one finger, without a jump, and further for a quick one', () => {
    touch([1, 100, 50]);
    drag([[1, 100, 50]], 40, -20);
    touch();
    assert.deepEqual(done(), ['move']);
    const slow = way('move');
    assert.ok(slow.x >= 35 && slow.x < 90 && slow.y < 0, JSON.stringify(slow));
    wait(500);
    steps = [];
    touch([1, 100, 50]);
    drag([[1, 100, 50]], 40, -20, 2);
    assert.ok(way('move').x > 40, JSON.stringify(way('move')));
    assert.ok(steps.every(s => s.do !== 'move' || (Number.isInteger(s.x) && Number.isInteger(s.y))));
  });

  it('a tap clicks: the left button, with two fingers the right one, with three the middle one', () => {
    tap([1, 100, 50]);
    assert.deepEqual(done(), ['press left']);
    wait(200);
    assert.deepEqual(done(), ['press left', 'release left']);
    steps = [];
    tap([1, 100, 50], [2, 150, 50]);
    assert.deepEqual(done(), ['press right', 'release right']);
    steps = [];
    // The fingers come and go one after another.
    touch([1, 100, 50]);
    touch([1, 100, 50], [2, 150, 52]);
    touch([1, 100, 50], [2, 150, 52], [3, 200, 50]);
    touch([2, 150, 52], [3, 200, 50]);
    touch([3, 200, 50]);
    touch();
    assert.deepEqual(done(), ['press middle', 'release middle']);
  });

  it('a finger that rests, or moves, clicks nothing', () => {
    touch([1, 100, 50]);
    wait(400);
    touch();
    touch([1, 100, 50]);
    drag([[1, 100, 50]], 10, 0, 2);
    touch();
    wait(500);
    assert.ok(!done().some(s => s.startsWith('press')));
  });

  it('two taps click twice, and a tap and then a drag drags', () => {
    tap([1, 100, 50]);
    wait(80);
    tap([1, 102, 50]);
    wait(300);
    assert.deepEqual(done(), ['press left', 'release left', 'press left', 'release left']);
    steps = [];
    tap([1, 100, 50]);
    wait(80);
    touch([1, 100, 50]);
    wait(300);
    drag([[1, 100, 50]], 60, 0);
    assert.deepEqual(done(), ['press left', 'move']);
    touch();
    wait(300);
    assert.deepEqual(done(), ['press left', 'move', 'release left']);
  });

  it('two fingers scroll one way only: the page goes with them', () => {
    touch([1, 100, 50], [2, 150, 50]);
    drag([[1, 100, 50], [2, 150, 50]], 8, 80);
    touch([2, 158, 130]);
    drag([[2, 158, 130]], 0, 10, 2);
    touch();
    wait(300);
    assert.deepEqual(done(), ['scroll']);
    assert.ok(way('scroll').y > 120 && way('scroll').x === 0, JSON.stringify(way('scroll')));
    steps = [];
    touch([1, 100, 50], [2, 150, 50]);
    drag([[1, 100, 50], [2, 150, 50]], 80, 8);
    assert.ok(way('scroll').x < -120 && way('scroll').y === 0, JSON.stringify(way('scroll')));
  });

  it('scrolls the other way when it is reversed, and moves the pointer as before', () => {
    pad = createPad({ zoneAt: () => 'pad', speed: 1, reversed: true, onStep: step => steps.push(step), after });
    touch([1, 100, 50], [2, 150, 50]);
    drag([[1, 100, 50], [2, 150, 50]], 0, 80);
    touch();
    assert.ok(way('scroll').y < -120 && way('scroll').x === 0, JSON.stringify(way('scroll')));
    touch([1, 100, 50], [2, 150, 50]);
    drag([[1, 100, 50], [2, 150, 50]], 80, 0);
    touch();
    assert.ok(way('scroll').x > 120, JSON.stringify(way('scroll')));
    touch([1, 100, 50]);
    drag([[1, 100, 50]], 40, 0);
    assert.ok(way('move').x > 0);
  });

  it('a finger on a button holds it, while another moves the pointer', () => {
    const button: [number, number, number] = [1, 50, 190];
    touch(button);
    wait(600);
    touch(button, [2, 100, 50]);
    for (let i = 1; i <= 10; i++) {
      wait(10);
      touch(button, [2, 100 + 5 * i, 50]);
    }
    touch(button);
    assert.deepEqual(done(), ['press left', 'move']);
    touch();
    assert.deepEqual(done(), ['press left', 'move', 'release left']);
    steps = [];
    tap([1, 290, 190]);
    tap([1, 150, 190]);
    assert.deepEqual(done(), ['press right', 'release right', 'press middle', 'release middle']);
  });

  it('leaves no button down when it is taken away, and takes no finger from beside it', () => {
    touch([1, 50, 190]);
    pad.cancel();
    pad.cancel();
    tap([2, 100, 50]);
    pad.cancel();
    wait(500);
    assert.deepEqual(done(), ['press left', 'release left', 'press left', 'release left']);
    steps = [];
    tap([3, -20, 50]);
    tap([3, 100, 400]);
    wait(500);
    assert.deepEqual(steps, []);
  });
});

describe('padLayout', () => {
  it('has the buttons side by side under the pad where there is room, and every place belongs to something', () => {
    for (const [width, height] of [[353, 211], [152, 138], [143, 120], [680, 276], [341, 560]]) {
      const card = padLayout({ width, height }, true);
      assert.deepEqual(card.buttons.map(b => b.button), ['left', 'middle', 'right']);
      assert.equal(card.padHeight + BUTTON_GAP + card.buttonHeight, height);
      const last = card.buttons[2];
      assert.ok(Math.abs(last.left + last.width - width) < 0.01 && card.buttons.every(b => b.width >= 25) && card.padHeight >= 60, `${width} x ${height}`);
      for (let x = 0; x <= width; x += 3) for (let y = 0; y <= height; y += 3) assert.ok(zoneAt(card, width, x, y));
    }
    assert.equal(padLayout({ width: 353, height: 63 }, true).buttonHeight, 0);
    assert.equal(zoneAt(padLayout({ width: 353, height: 211 }, false), 353, 10, 205), 'pad');
  });
});
