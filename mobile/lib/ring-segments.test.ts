import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { litSegments } from './ring-segments.ts';

describe('litSegments', () => {
  test('lights none without a value or at zero', () => {
    assert.equal(litSegments(null, 24), 0);
    assert.equal(litSegments(0, 24), 0);
    assert.equal(litSegments(-0.2, 24), 0);
    assert.equal(litSegments(Number.NaN, 24), 0);
  });

  test('lights the nearest whole number of segments', () => {
    assert.equal(litSegments(0.5, 24), 12);
    assert.equal(litSegments(0.26, 24), 6);
  });

  test('lights one for a small value and keeps the last dark until the top', () => {
    assert.equal(litSegments(0.01, 24), 1);
    assert.equal(litSegments(0.99, 24), 23);
    assert.equal(litSegments(1, 24), 24);
    assert.equal(litSegments(1.4, 24), 24);
  });
});
