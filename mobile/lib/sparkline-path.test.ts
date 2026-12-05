/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sparklinePaths, valueY } from './sparkline-path.ts';

const box = { width: 100, height: 50, min: 0, max: 100, window: 10, maxGap: 3, inset: 0 };

test('readings go from left to right by time, values from bottom to top', () => {
  const { line, area } = sparklinePaths(
    [
      { t: 100, v: 0 },
      { t: 105, v: 50 },
      { t: 110, v: 100 },
    ],
    { ...box, maxGap: 10 },
  );

  assert.equal(line, 'M0,50L50,25L100,0');
  assert.equal(area, 'M0,50L0,50L50,25L100,0L100,50Z');
});

test('a long pause breaks the line', () => {
  const { line } = sparklinePaths(
    [
      { t: 101, v: 10 },
      { t: 102, v: 10 },
      { t: 108, v: 20 },
      { t: 109, v: 20 },
    ],
    box,
  );

  assert.equal(line, 'M20,45L30,45M90,40L100,40');
});

test('readings older than the window are left out, values outside min-max are clamped', () => {
  const { line } = sparklinePaths(
    [
      { t: 1, v: 50 },
      { t: 108, v: -20 },
      { t: 110, v: 250 },
    ],
    box,
  );

  assert.equal(line, 'M80,50L100,0');
});

test('nothing to draw with fewer than two readings in a run', () => {
  assert.deepEqual(sparklinePaths([], box), { line: '', area: '' });
  assert.deepEqual(sparklinePaths([{ t: 1, v: 5 }], box), { line: '', area: '' });
});

test('valueY: min at the bottom, max at the top, inside the inset; outside values stay at the edge', () => {
  const o = { height: 100, min: 0, max: 50, inset: 2 };
  assert.equal(valueY(0, o), 98);
  assert.equal(valueY(50, o), 2);
  assert.equal(valueY(25, o), 50);
  assert.equal(valueY(80, o), 2);
  assert.equal(valueY(-5, o), 98);
});
