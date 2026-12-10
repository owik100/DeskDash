import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { connectionLight } from './connection-light.ts';

describe('connectionLight', () => {
  it('is green when connected, yellow only for a first attempt, red otherwise', () => {
    assert.equal(connectionLight({ status: 'connected', server: '0.1.0' }), 'connected');
    assert.equal(connectionLight({ status: 'connecting', retry: false }), 'connecting');
    assert.equal(connectionLight({ status: 'paused' }), 'connecting');
    assert.equal(connectionLight({ status: 'connecting', retry: true }), 'down');
    assert.equal(connectionLight({ status: 'waiting', error: 'Failed to fetch', retryAt: 0 }), 'down');
    assert.equal(connectionLight({ status: 'refused', error: 'not paired' }), 'down');
    assert.equal(connectionLight({ status: 'noServer' }), 'down');
    assert.equal(connectionLight({ status: 'notPaired' }), 'down');
  });
});
