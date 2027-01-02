import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dotWhenConnected, findHeadKind, headItems, HeadKinds, MAX_HEAD_WIDGETS } from './head-kinds.ts';

describe('headItems', () => {
  it('has the connection dot first, or where the dashboard puts it, and only once', () => {
    assert.deepEqual(headItems(undefined), [{ kind: 'dot' }]);
    assert.deepEqual(headItems([{ kind: 'clock' }]), [{ kind: 'dot' }, { kind: 'clock' }]);
    const moved = [{ kind: 'clock' }, { kind: 'dot', config: { whenConnected: false } }, { kind: 'battery' }];
    assert.deepEqual(headItems(moved), moved);
    assert.deepEqual(headItems([...moved, { kind: 'dot' }]), moved);
  });

  it('fits every kind with the dot in what the server keeps', () => {
    assert.ok(HeadKinds.length + 1 <= MAX_HEAD_WIDGETS);
  });

  it('shows the dot while connected unless it is turned off', () => {
    assert.equal(dotWhenConnected({ kind: 'dot' }), true);
    assert.equal(dotWhenConnected({ kind: 'dot', config: { whenConnected: false } }), false);
  });
});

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
