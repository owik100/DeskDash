import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { formatBrowserCodeInput, pairBrowser, readBrowserSession, unpairBrowser } from './browser.ts';

type Reply = { status: number; body?: unknown };

function fakeFetch(reply: Reply, seen?: { url?: string; init?: RequestInit }): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (seen) {
      seen.url = String(input);
      seen.init = init;
    }

    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: reply.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

describe('formatBrowserCodeInput', () => {
  test('masks the code as ABCD-EFGH while typing', () => {
    assert.equal(formatBrowserCodeInput('abc'), 'ABC');
    assert.equal(formatBrowserCodeInput('abcdefgh'), 'ABCD-EFGH');
    assert.equal(formatBrowserCodeInput('abcd-efgh'), 'ABCD-EFGH');
    assert.equal(formatBrowserCodeInput('ab cd ef gh xx'), 'ABCD-EFGH');
    assert.equal(formatBrowserCodeInput('ab-cd'), 'ABCD');
  });
});

describe('browser client calls', () => {
  test('readBrowserSession returns the device with the cookie and null when not paired or off', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const paired = await readBrowserSession('https://pc:5268', fakeFetch({ status: 200, body: { id: 'd1', name: 'Safari', dashboardId: 'pc' } }, seen));
    assert.deepEqual(paired, { deviceId: 'd1', name: 'Safari', dashboardId: 'pc' });
    assert.equal(seen.url, 'https://pc:5268/api/devices/me');
    assert.equal(seen.init?.credentials, 'include');
    assert.equal(await readBrowserSession('https://pc:5268', fakeFetch({ status: 401 })), null);
    assert.equal(await readBrowserSession('https://pc:5268', fakeFetch({ status: 404 })), null);
  });

  test('pairBrowser posts the code and name with the cookie and reports the server refusal', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const ok = await pairBrowser('https://pc:5268', 'ABCD-EFGH', 'Safari', fakeFetch({ status: 200, body: { deviceId: 'd1', name: 'Safari' } }, seen));
    assert.deepEqual(ok, { ok: true, deviceId: 'd1', name: 'Safari' });
    assert.equal(seen.url, 'https://pc:5268/api/pair/browser');
    assert.equal(seen.init?.method, 'POST');
    assert.equal(seen.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(seen.init?.body)), { code: 'ABCD-EFGH', name: 'Safari' });

    const refused = await pairBrowser('https://pc:5268', 'NOPE', 'Safari', fakeFetch({ status: 403, body: { error: 'The code is wrong.', code: 'wrongCode' } }));
    assert.deepEqual(refused, { ok: false, error: 'The code is wrong.', code: 'wrongCode' });
  });

  test('unpairBrowser deletes its own device with the cookie', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    assert.equal(await unpairBrowser('https://pc:5268', fakeFetch({ status: 204 }, seen)), true);
    assert.equal(seen.url, 'https://pc:5268/api/devices/me');
    assert.equal(seen.init?.method, 'DELETE');
    assert.equal(seen.init?.credentials, 'include');
    assert.equal(await unpairBrowser('https://pc:5268', fakeFetch({ status: 401 })), true);
    assert.equal(await unpairBrowser('https://pc:5268', fakeFetch({ status: 500 })), false);
  });
});
