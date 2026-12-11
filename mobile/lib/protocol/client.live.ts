/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { DeskClient } from './client.ts';

// The real client against a running server, over real SignalR. Not part of npm test: run it with npm run test:live
// (skipped unless DESKDASH_URL is set):
//   dotnet run --project src/DeskDash.Server --launch-profile http -- --platform fake
//   DESKDASH_URL=http://localhost:5267 npm run test:live
// Connects with the viewer token from the admin API (a server on this computer), which reads only; while phones on
// USB are set up the admin API also needs the admin key (the server's admin.key file): DESKDASH_ADMIN_KEY=<key>.
// The action test needs a paired device's token (POST /api/admin/pairing, then POST /api/pair): DESKDASH_TOKEN=<token>.
// Changes nothing on the PC: only reads and actions the server must refuse.

const url = process.env.DESKDASH_URL;
const deviceToken = process.env.DESKDASH_TOKEN;
const adminKey = process.env.DESKDASH_ADMIN_KEY;
const skip = url ? false : 'DESKDASH_URL is not set';
const skipActions = url && deviceToken ? false : 'DESKDASH_URL or DESKDASH_TOKEN is not set';

let client: DeskClient;

async function viewerToken(): Promise<string> {
  const response = await fetch(`${url}/api/admin/viewer-token`, {
    method: 'POST',
    headers: { 'X-DeskDash-Admin': '1', ...(adminKey ? { Cookie: `deskdash-admin=${adminKey}` } : {}) },
  });
  if (!response.ok) throw new Error(`viewer token: HTTP ${response.status}`);
  return ((await response.json()) as { token: string }).token;
}

before(() => {
  if (skip || !url) return;
  client = new DeskClient({ url, device: 'client.live.test', token: () => deviceToken ?? viewerToken() });
});

after(() => client?.pause());

function until<T>(read: () => T | undefined, what: string, ms = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      const value = read();
      if (value !== undefined) resolve(value);
      else if (Date.now() - started > ms) reject(new Error(`No ${what} within ${ms} ms`));
      else setTimeout(check, 50);
    };
    check();
  });
}

test('connects, says Hello and gets values of watched keys', { skip }, async () => {
  client.start();
  const state = await until(() => {
    const s = client.getState();
    return s.status === 'connected' ? s : undefined;
  }, 'connection');
  assert.match(state.server, /^\d+\.\d+\.\d+/);

  client.watch('cpu.usage', () => {});
  client.watch('audio.muted', () => {});

  const cpu = await until(() => client.get('cpu.usage'), 'cpu.usage');
  assert.equal(typeof cpu.v, 'number');
  const muted = await until(() => client.get('audio.muted'), 'audio.muted');
  assert.equal(typeof muted.v, 'boolean');
});

test('cpu.usage keeps coming, about once a second', { skip }, async () => {
  await until(() => (client.history('cpu.usage').length >= 3 ? true : undefined), 'three CPU readings', 6000);
});

test('the server checks actions and answers with a code', { skip: skipActions }, async () => {
  assert.deepEqual(await client.action('nope.nothing'), {
    ok: false,
    error: 'Unknown action: nope.nothing',
    code: 'unknownAction',
  });

  const tooLoud = await client.action('audio.setVolume', 500);
  assert.equal(tooLoud.ok, false);
  assert.equal(tooLoud.code, 'invalidArguments');
});
