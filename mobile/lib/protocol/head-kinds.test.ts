import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findHeadKind } from './head-kinds.ts';

describe('findHeadKind', () => {
  it('finds battery, not an unknown or missing kind', () => {
    assert.equal(findHeadKind('battery')?.name, 'Device battery');
    assert.equal(findHeadKind('wifi'), undefined);
    assert.equal(findHeadKind(undefined), undefined);
  });
});
