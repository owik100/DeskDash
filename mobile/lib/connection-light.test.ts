import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { alertFrameShown, connectionLight, dotShown } from './connection-light.ts';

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

describe('dotShown', () => {
  it('leaves out only the green dot, and only when asked to', () => {
    assert.equal(dotShown('connected', true), true);
    assert.equal(dotShown('connected', false), false);
    assert.equal(dotShown('connecting', false), true);
    assert.equal(dotShown('down', false), true);
  });
});

describe('alertFrameShown', () => {
  it('shows the red frame exactly when the dot is red and the setting is on', () => {
    const states = {
      'connected': { status: 'connected', server: '0.1.0' },
      'a first attempt': { status: 'connecting', retry: false },
      'paused': { status: 'paused' },
    } as const;
    for (const [name, state] of Object.entries(states)) {
      assert.equal(alertFrameShown(state, true), false, `${name}: no frame`);
    }
    assert.equal(alertFrameShown({ status: 'connecting', retry: true }, true), true);
    assert.equal(alertFrameShown({ status: 'waiting', error: 'Failed to fetch', retryAt: 0 }, true), true);
    assert.equal(alertFrameShown({ status: 'refused', error: 'not paired' }, true), true);
    assert.equal(alertFrameShown({ status: 'noServer' }, true), true);
    assert.equal(alertFrameShown({ status: 'notPaired' }, true), true);
  });

  it('is off when the setting is off, whatever the connection', () => {
    assert.equal(alertFrameShown({ status: 'connected', server: '0.1.0' }, false), false);
    assert.equal(alertFrameShown({ status: 'connecting', retry: true }, false), false);
    assert.equal(alertFrameShown({ status: 'waiting', error: 'Failed to fetch', retryAt: 0 }, false), false);
    assert.equal(alertFrameShown({ status: 'refused', error: 'not paired' }, false), false);
    assert.equal(alertFrameShown({ status: 'noServer' }, false), false);
  });
});
