import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { Dashboard } from './protocol/types';
import { clearSavedDashboard, readSavedDashboard, saveDashboard, type TextStorage } from './saved-dashboard.ts';

const dashboard: Dashboard = {
  id: 'pc',
  name: 'PC',
  profile: 'phone-portrait',
  columns: 4,
  rows: 8,
  head: [{ kind: 'clock' }],
  pages: [{ id: 'main', name: 'Main', widgets: [{ id: 'cpu', kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage' } }] }],
};

function memory(): TextStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: async key => items.get(key) ?? null,
    setItem: async (key, value) => void items.set(key, value),
    removeItem: async key => void items.delete(key),
  };
}

describe('saved dashboard', () => {
  test('comes back as it was saved, for the same pairing', async () => {
    const storage = memory();
    assert.equal(await readSavedDashboard(storage, 'd1'), null);

    await saveDashboard(storage, 'd1', dashboard);

    assert.deepEqual(await readSavedDashboard(storage, 'd1'), dashboard);
  });

  test('is not shown to another pairing', async () => {
    const storage = memory();
    await saveDashboard(storage, 'd1', dashboard);

    assert.equal(await readSavedDashboard(storage, 'd2'), null);
  });

  test('only the last one is kept, and unpairing removes it', async () => {
    const storage = memory();
    await saveDashboard(storage, 'd1', dashboard);
    await saveDashboard(storage, 'd1', { ...dashboard, id: 'games' });
    assert.equal((await readSavedDashboard(storage, 'd1'))?.id, 'games');
    assert.equal(storage.items.size, 1);

    await clearSavedDashboard(storage);

    assert.equal(await readSavedDashboard(storage, 'd1'), null);
    assert.equal(storage.items.size, 0);
  });

  test('a damaged one counts as none', async () => {
    const storage = memory();
    await saveDashboard(storage, 'd1', dashboard);
    const [key] = storage.items.keys();
    const broken = [
      '{"deviceId":"d1","dash',
      'null',
      '[]',
      '{"deviceId":"d1"}',
      '{"deviceId":"d1","dashboard":{"id":"pc"}}',
      '{"deviceId":"d1","dashboard":{"id":"pc","pages":[null]}}',
      '{"deviceId":"d1","dashboard":{"id":"pc","pages":[{"id":"a","name":"A","widgets":[{"id":"w","kind":"gauge"}]}]}}',
    ];
    for (const text of broken) {
      storage.items.set(key, text);
      assert.equal(await readSavedDashboard(storage, 'd1'), null, text);
    }
  });

  test('a storage that fails is no error for the app', async t => {
    t.mock.method(console, 'warn', () => {});
    const fail = async () => {
      throw new Error('disk full');
    };
    const storage: TextStorage = { getItem: fail, setItem: fail, removeItem: fail };

    await saveDashboard(storage, 'd1', dashboard);
    await clearSavedDashboard(storage);
    assert.equal(await readSavedDashboard(storage, 'd1'), null);
  });
});
