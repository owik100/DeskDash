/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { browserServer, resetBrowserServerForTests } from './browser-server.ts';
import { STORAGE_KEY } from './simulation.ts';

// Run with: npm test

const globals = globalThis as { localStorage?: unknown; BroadcastChannel?: unknown };
const saved = { localStorage: globals.localStorage, BroadcastChannel: globals.BroadcastChannel };

afterEach(() => {
  globals.localStorage = saved.localStorage;
  globals.BroadcastChannel = saved.BroadcastChannel;
  resetBrowserServerForTests();
});

class FakeChannel {
  static names: string[] = [];
  onmessage = null;
  constructor(name: string) {
    FakeChannel.names.push(name);
  }
  postMessage() {}
  close() {}
}

describe('browserServer', () => {
  test('one server per page, kept in localStorage, told about other tabs', () => {
    const data = new Map<string, string>();
    globals.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    globals.BroadcastChannel = FakeChannel;

    const server = browserServer();
    server.setPhoneDashboard('demo-2');

    assert.equal(browserServer(), server);
    assert.ok(data.get(STORAGE_KEY)?.includes('demo-2'));
    assert.deepEqual(FakeChannel.names, ['deskdash-simulation']);
  });

  test('without localStorage and BroadcastChannel: still a working server', () => {
    globals.localStorage = undefined;
    globals.BroadcastChannel = undefined;

    const server = browserServer();

    assert.deepEqual(server.dashboards().map(d => d.id), ['demo']);
  });
});
