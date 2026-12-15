import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MAX_PAGE_DOTS, pageBarMode, pageIndicator } from './page-indicator.ts';

describe('pageBarMode', () => {
  it('one page: its name only', () => {
    assert.equal(pageBarMode(1, 500, 100), 'single');
  });

  it('the page names while they fit, also before they are measured', () => {
    assert.equal(pageBarMode(3, undefined, undefined), 'names');
    assert.equal(pageBarMode(3, 180, undefined), 'names');
    assert.equal(pageBarMode(3, 180, 200), 'names');
    assert.equal(pageBarMode(3, 200.5, 200), 'names');
  });

  it('the open name with dots when the names do not fit', () => {
    assert.equal(pageBarMode(3, 202, 200), 'compact');
  });
});

describe('pageIndicator', () => {
  it('shows nothing for one page, dots up to 7 pages, and a counter above', () => {
    assert.equal(MAX_PAGE_DOTS, 7);
    assert.deepEqual(pageIndicator(1, 0), { kind: 'none' });
    assert.deepEqual(pageIndicator(2, 1), { kind: 'dots', count: 2, index: 1 });
    assert.deepEqual(pageIndicator(7, 6), { kind: 'dots', count: 7, index: 6 });
    assert.deepEqual(pageIndicator(8, 2), { kind: 'counter', text: '3 / 8' });
  });
});
