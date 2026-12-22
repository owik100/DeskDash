import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findHeadKind, HeadKinds, MAX_HEAD_WIDGETS } from './head-kinds.ts';

describe('findHeadKind', () => {
  it('finds clock and battery, not an unknown or missing kind', () => {
    assert.equal(findHeadKind('clock')?.name, 'Clock');
    assert.equal(findHeadKind('battery')?.name, 'Device battery');
    assert.equal(findHeadKind('wifi'), undefined);
    assert.equal(findHeadKind(undefined), undefined);
  });

  it('lists clock first, then battery and the running timer, and allows 4 mini widgets', () => {
    assert.deepEqual(
      HeadKinds.map(k => k.kind),
      ['clock', 'battery', 'timer'],
    );
    assert.equal(MAX_HEAD_WIDGETS, 4);
  });
});
