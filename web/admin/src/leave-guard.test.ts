import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { isLeaving, leaveNow, setLeaveGuard } from './leave-guard.ts';

let stop: (() => void) | undefined;
afterEach(() => stop?.());

describe('leaveNow', () => {
  it('asks the page; staying keeps the page and its warnings', () => {
    stop = setLeaveGuard(() => false);

    assert.equal(leaveNow(), false);
    assert.equal(isLeaving(), false);
  });

  it('leaving: the page does not ask again as it unloads', () => {
    stop = setLeaveGuard(() => true);

    assert.equal(leaveNow(), true);
    assert.equal(isLeaving(), true);
  });
});
