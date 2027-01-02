import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keysIn, nextWith } from './rotation.ts';

test('the keys are those of the slots, in their order, each once', () => {
  const slots = ['value', 'feed2', 'feed3'];
  assert.deepEqual(keysIn(slots, { value: 'a', feed3: 'c', feed2: 'b', other: 'x' }), ['a', 'b', 'c']);
  assert.deepEqual(keysIn(slots, { value: 'a', feed2: 'a' }), ['a']);
  assert.deepEqual(keysIn(slots, {}), []);
});

test('the next by itself is the next that has something', () => {
  assert.equal(nextWith([true, true, true], 2), 0);
  assert.equal(nextWith([true, false, true], 0), 2, 'past an empty one');
  assert.equal(nextWith([true, false, false], 0), 0);
  assert.equal(nextWith([], 0), 0);
});
