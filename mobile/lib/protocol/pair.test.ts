/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { isNotPaired, localFirst, pair, unpairSelf, type FetchLike } from './pair.ts';

type Reply = { status: number; body: unknown } | Error | 'hang';

/** Answers per server address; records what was asked. */
function fakeFetch(replies: Record<string, Reply>) {
  const asked: { url: string; body: unknown }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    asked.push({ url, body: JSON.parse(init.body ?? 'null') });
    const reply = replies[new URL(url).origin];
    if (reply === undefined || reply instanceof Error) throw reply ?? new Error('Network request failed');
    if (reply === 'hang') {
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('Aborted'))));
    }
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, json: async () => reply.body };
  };
  return { fetchImpl, asked };
}

const PAIRED = { status: 200, body: { deviceId: 'd1', name: 'Pixel 7', token: 'secret' } };

describe('pair', () => {
  test('sends the code and the name, and gets the token', async () => {
    const { fetchImpl, asked } = fakeFetch({ 'http://pc:5267': PAIRED });

    const outcome = await pair(['http://pc:5267'], ' 123456 ', 'Pixel 7', fetchImpl);

    assert.deepEqual(outcome, { ok: true, server: 'http://pc:5267', deviceId: 'd1', name: 'Pixel 7', token: 'secret' });
    assert.deepEqual(asked, [{ url: 'http://pc:5267/api/pair', body: { code: '123456', name: 'Pixel 7' } }]);
  });

  test('an address that does not answer is skipped; the next one pairs', async () => {
    const { fetchImpl, asked } = fakeFetch({ 'http://a:1': new Error('Network request failed'), 'http://b:1': 'hang', 'http://c:1': PAIRED });

    const outcome = await pair(['http://a:1', 'http://b:1', 'http://c:1'], '1', 'P', fetchImpl, 30);

    assert.equal(outcome.ok && outcome.server, 'http://c:1');
    assert.equal(asked.length, 3);
  });

  test('localhost goes first: on a USB cable it pairs there and keeps that address', async () => {
    const { fetchImpl, asked } = fakeFetch({ 'http://192.168.0.102:5267': PAIRED, 'http://localhost:5267': PAIRED });

    const outcome = await pair(['http://192.168.0.102:5267', 'http://localhost:5267'], '123456', 'Pixel 7', fetchImpl);

    assert.equal(outcome.ok && outcome.server, 'http://localhost:5267');
    assert.deepEqual(asked.map(a => a.url), ['http://localhost:5267/api/pair']);
  });

  test('without the cable localhost is refused, and Wi-Fi pairs', async () => {
    const { fetchImpl, asked } = fakeFetch({ 'http://192.168.0.102:5267': PAIRED });

    const outcome = await pair(['http://192.168.0.102:5267', 'http://localhost:5267'], '123456', 'Pixel 7', fetchImpl);

    assert.equal(outcome.ok && outcome.server, 'http://192.168.0.102:5267');
    assert.deepEqual(asked.map(a => new URL(a.url).hostname), ['localhost', '192.168.0.102']);
    assert.deepEqual(localFirst(['http://a:1', 'http://127.0.0.1:1', 'http://b:1', 'nonsense']), ['http://127.0.0.1:1', 'http://a:1', 'http://b:1', 'nonsense']);
  });

  test('the first server that answers decides, also with a no', async () => {
    const { fetchImpl, asked } = fakeFetch({
      'http://a:1': { status: 403, body: { error: 'The code is wrong.', code: 'wrongCode' } },
      'http://b:1': PAIRED,
    });

    const outcome = await pair(['http://a:1', 'http://b:1'], '1', 'P', fetchImpl);

    assert.deepEqual(outcome, { ok: false, error: 'The code is wrong.', code: 'wrongCode' });
    assert.equal(asked.length, 1, 'a wrong code is wrong on every address');
  });

  test('no address answers: unreachable, with what each said', async () => {
    const { fetchImpl } = fakeFetch({ 'http://b:1': 'hang' });

    const outcome = await pair(['http://a:1', 'http://b:1'], '1', 'P', fetchImpl, 20);

    assert.equal(outcome.ok, false);
    assert.equal(!outcome.ok && outcome.code, 'unreachable');
    assert.match(!outcome.ok ? outcome.error : '', /http:\/\/a:1: Network request failed; http:\/\/b:1: no answer within/);
  });

  test('what to check depends on where it failed: the network, or the USB cable at localhost', async () => {
    const { fetchImpl } = fakeFetch({});

    const lan = await pair(['http://192.168.0.2:5267'], '1', 'P', fetchImpl);
    const usb = await pair(['http://localhost:52687'], '1', 'P', fetchImpl);
    const both = await pair(['http://192.168.0.2:5267', 'http://localhost:5267'], '1', 'P', fetchImpl);

    assert.match(!lan.ok ? lan.error : '', /same network as the computer\?$/);
    assert.doesNotMatch(!lan.ok ? lan.error : '', /USB/);
    assert.match(!usb.ok ? usb.error : '', /I'm connecting with a USB cable/);
    assert.doesNotMatch(!usb.ok ? usb.error : '', /same network/);
    assert.match(!both.ok ? both.error : '', /same network.*USB/);
    assert.doesNotMatch(!both.ok ? both.error : '', /phone on/);
  });

  test('an answer that is not JSON still says what happened', async () => {
    const fetchImpl: FetchLike = async () => ({ ok: false, status: 404, json: async () => Promise.reject(new Error('not JSON')) });

    assert.deepEqual(await pair(['http://old:1'], '1', 'P', fetchImpl), {
      ok: false,
      error: 'The server answered HTTP 404.',
      code: 'failed',
    });
  });
});

describe('unpairSelf', () => {
  test('asks the server to remove this device, with its token', async () => {
    const asked: { url: string; method: string; auth: string }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      asked.push({ url, method: init.method, auth: init.headers.Authorization });
      return { ok: true, status: 204, json: async () => null };
    };

    assert.equal(await unpairSelf('http://pc:5267', 'secret', fetchImpl), 'removed');
    assert.deepEqual(asked, [{ url: 'http://pc:5267/api/devices/me', method: 'DELETE', auth: 'Bearer secret' }]);
  });

  test('a server that no longer knows the device: already removed', async () => {
    const fetchImpl: FetchLike = async () => ({ ok: false, status: 401, json: async () => ({ code: 'notPaired' }) });

    assert.equal(await unpairSelf('http://pc', 't', fetchImpl), 'removed');
  });

  test('no answer, or a server error: the device is still listed there', async () => {
    const down: FetchLike = async () => Promise.reject(new Error('Network request failed'));
    const broken: FetchLike = async () => ({ ok: false, status: 409, json: async () => ({}) });

    assert.equal(await unpairSelf('http://pc', 't', down), 'unreachable');
    assert.equal(await unpairSelf('http://pc', 't', broken), 'unreachable');
  });
});

describe('isNotPaired', () => {
  test("recognizes the server's refusal", () => {
    assert.equal(isNotPaired('This device is not paired with the server, or was removed.'), true);
    assert.equal(isNotPaired('Protocol 2 is not supported'), false);
  });
});
