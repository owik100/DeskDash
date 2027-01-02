import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { swipeOffset, swipeStarts, swipeStep } from './page-swipe.ts';

describe('swiping between the pages', () => {
  test('starts soon, also when the thumb goes at a slant', () => {
    assert.equal(swipeStarts(-12, 0), true);
    assert.equal(swipeStarts(20, 15), true);
    assert.equal(swipeStarts(6, 0), false, 'a tap');
    assert.equal(swipeStarts(12, 20), false, 'up or down');
  });

  test('changes the page after a long drag or a short quick one', () => {
    assert.equal(swipeStep(-70, 0), 1);
    assert.equal(swipeStep(70, 0), -1);
    assert.equal(swipeStep(-25, -0.6), 1, 'a flick');
    assert.equal(swipeStep(25, 0.6), -1);
    assert.equal(swipeStep(-40, -0.05), 0, 'short and slow');
    assert.equal(swipeStep(0, -2), 0);
  });

  test('is taken back by moving the finger back', () => {
    assert.equal(swipeStep(-120, 0.5), 0);
    assert.equal(swipeStep(120, -0.5), 0);
  });

  test('moves the page with the finger, and less where there is no more', () => {
    assert.equal(swipeOffset(-10, 0, 3), 0);
    assert.equal(swipeOffset(-110, 0, 3), -100);
    assert.equal(swipeOffset(110, 1, 3), 100);
    assert.equal(swipeOffset(110, 0, 3), 25);
    assert.equal(swipeOffset(-110, 2, 3), -25);
  });
});
