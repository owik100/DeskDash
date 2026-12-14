import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ensureStorage } from './storage-fallback.ts';

describe('ensureStorage', () => {
  it('puts storage in memory in place of storage the browser blocks', () => {
    const page = {};
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(page, name, {
        configurable: true,
        get() {
          throw new Error('The operation is insecure.');
        },
      });
    }

    ensureStorage(page);

    const local = (page as { localStorage: Storage }).localStorage;
    local.setItem('deskdash.theme', 'dark');
    assert.equal(local.getItem('deskdash.theme'), 'dark');
    assert.deepEqual(Object.keys(local), ['deskdash.theme']);
    local.removeItem('deskdash.theme');
    assert.equal(local.getItem('deskdash.theme'), null);
    assert.equal((page as { sessionStorage: Storage }).sessionStorage.getItem('x'), null);
  });

  it('leaves working storage alone', () => {
    const storage = { getItem: () => null };
    const page = { localStorage: storage, sessionStorage: storage };

    ensureStorage(page);

    assert.equal(page.localStorage, storage);
  });
});
