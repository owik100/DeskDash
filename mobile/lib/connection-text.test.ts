import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { connectionText } from './connection-text.ts';

describe('the connection in the settings', () => {
  test('a first attempt is no problem yet, one after a failure is', () => {
    assert.deepEqual(connectionText({ status: 'connecting', retry: false }), { text: 'Connecting…', tone: 'none' });
    assert.equal(connectionText({ status: 'connecting', retry: true }).tone, 'bad');
    // The same words while it waits and while it tries, or they would flicker.
    assert.deepEqual(connectionText({ status: 'connecting', retry: true }), connectionText({ status: 'waiting', error: 'x', retryAt: 0 }));
  });

  test('a device the PC removed is to pair again; another refusal says why', () => {
    assert.equal(connectionText({ status: 'refused', error: 'This device is not paired' }).text, 'Pair again');
    assert.equal(connectionText({ status: 'refused', error: 'Update the app' }).note, 'Update the app');
  });
});
