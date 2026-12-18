/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { hmacSha256Hex } from './hmac.ts';
import {
  PROOF_MISMATCH,
  changedCertificate,
  checkCodeOf,
  isManualCode,
  isNotPaired,
  localFirst,
  needsNewPairing,
  normalizeManualCode,
  pair,
  pairByHand,
  pairWithLink,
  unpairSelf,
  type FetchLike,
  type PinningLike,
} from './pair.ts';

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

const FP = 'ab'.repeat(32);
const OTHER_FP = 'cd'.repeat(32);
const NONCE = '00112233445566778899aabbccddeeff';

/** The phone's pinning: what was pinned, in order, and which certificate each address shows. */
function fakePinning(shown: Record<string, string | Error> = {}) {
  const pins: string[][] = [];
  const pinning: PinningLike = {
    async fingerprintOf(host, port) {
      const fp = shown[`${host}:${port}`];
      if (fp === undefined || fp instanceof Error) throw fp ?? new Error('Connection refused');
      return fp;
    },
    randomHex: () => NONCE,
    setPins: fingerprints => void pins.push([...fingerprints]),
  };
  return { pinning, pins };
}

/** A server that proves the manual code for the certificate FP and pairs with it. */
function proofServer(code: string, overrides: Partial<Record<'proof' | 'pair', { status: number; body: unknown }>> = {}) {
  const asked: { url: string; body: unknown }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const body = JSON.parse(init.body ?? 'null') as { nonce?: string };
    asked.push({ url, body });
    const reply = url.endsWith('/api/pair/proof')
      ? (overrides.proof ?? { status: 200, body: { proof: hmacSha256Hex(code, body.nonce + FP) } })
      : (overrides.pair ?? PAIRED);
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body };
  };
  return { fetchImpl, asked };
}

describe('pairWithLink', () => {
  const link = { code: 'LONGCODE', servers: ['https://192.168.0.5:5268'], fingerprint: FP };

  test('pins the link fingerprint before the code goes out, and keeps it', async () => {
    const { pinning, pins } = fakePinning();
    const { fetchImpl, asked } = fakeFetch({ 'https://192.168.0.5:5268': PAIRED });

    const outcome = await pairWithLink(link, 'Pixel 7', pinning, [OTHER_FP], false, fetchImpl);

    assert.deepEqual(pins, [[OTHER_FP, FP]]);
    assert.equal(outcome.ok && outcome.fingerprint, FP);
    assert.deepEqual(asked, [{ url: 'https://192.168.0.5:5268/api/pair', body: { code: 'LONGCODE', name: 'Pixel 7' } }]);
  });

  test('a failed pairing puts the pins back', async () => {
    const { pinning, pins } = fakePinning();
    const { fetchImpl } = fakeFetch({ 'https://192.168.0.5:5268': { status: 403, body: { error: 'The code is wrong.', code: 'wrongCode' } } });

    const outcome = await pairWithLink(link, 'P', pinning, [OTHER_FP], false, fetchImpl);

    assert.equal(outcome.ok, false);
    assert.deepEqual(pins, [[OTHER_FP, FP], [OTHER_FP]]);
  });

  test('a link without a fingerprint comes from a server before HTTPS', async () => {
    const outcome = await pairWithLink({ code: '123456', servers: ['http://pc:5267'] }, 'P', fakePinning().pinning, [], false, fakeFetch({}).fetchImpl);

    assert.equal(!outcome.ok && outcome.code, 'oldServer');
  });

  test('without the pinning (Expo Go) nothing is sent', async () => {
    const { fetchImpl, asked } = fakeFetch({});

    const outcome = await pairWithLink(link, 'P', null, [], false, fetchImpl);

    assert.equal(!outcome.ok && outcome.code, 'noPinning');
    assert.equal(asked.length, 0);
  });

  test('in development the "dev" port pairs over plain HTTP, without a pin', async () => {
    const { pinning, pins } = fakePinning();
    const { fetchImpl, asked } = fakeFetch({ 'http://192.168.0.5:5267': PAIRED });

    const outcome = await pairWithLink({ ...link, devPort: 5267 }, 'P', pinning, [], true, fetchImpl);

    assert.equal(outcome.ok && outcome.server, 'http://192.168.0.5:5267');
    assert.equal(outcome.ok && outcome.fingerprint, undefined);
    assert.deepEqual(pins, []);
    assert.equal(asked[0].url, 'http://192.168.0.5:5267/api/pair');
  });

  test('a release build ignores "dev" and pins', async () => {
    const { pinning } = fakePinning();
    const { fetchImpl } = fakeFetch({ 'https://192.168.0.5:5268': PAIRED });

    const outcome = await pairWithLink({ ...link, devPort: 5267 }, 'P', pinning, [], false, fetchImpl);

    assert.equal(outcome.ok && outcome.fingerprint, FP);
  });
});

describe('pairByHand', () => {
  const server = 'https://192.168.0.5:5268';

  test('the server proves the code for the certificate it shows; then the code goes out', async () => {
    const { pinning, pins } = fakePinning({ '192.168.0.5:5268': FP });
    const { fetchImpl, asked } = proofServer('K7QM4XPA9TRD');

    const outcome = await pairByHand(server, ' k7qm-4xpa-9trd ', 'Pixel 7', pinning, [], false, fetchImpl);

    assert.equal(outcome.ok && outcome.fingerprint, FP);
    assert.deepEqual(pins, [[FP]]);
    assert.deepEqual(asked, [
      { url: `${server}/api/pair/proof`, body: { nonce: NONCE } },
      { url: `${server}/api/pair`, body: { code: 'K7QM4XPA9TRD', name: 'Pixel 7' } },
    ]);
  });

  test('a computer in between: its certificate is not the one the proof names, and the code is not sent', async () => {
    const { pinning, pins } = fakePinning({ '192.168.0.5:5268': OTHER_FP });
    const { fetchImpl, asked } = proofServer('K7QM4XPA9TRD');

    const outcome = await pairByHand(server, 'K7QM4XPA9TRD', 'P', pinning, [], false, fetchImpl);

    assert.deepEqual(outcome, { ok: false, code: 'proofMismatch', error: PROOF_MISMATCH });
    assert.deepEqual(asked.map(a => a.url), [`${server}/api/pair/proof`]);
    assert.deepEqual(pins, [[OTHER_FP], []]);
  });

  test('a typo fails the proof the same way, before the code goes out', async () => {
    const { pinning } = fakePinning({ '192.168.0.5:5268': FP });
    const { fetchImpl, asked } = proofServer('K7QM4XPA9TRD');

    const outcome = await pairByHand(server, 'K7QM4XPA9TRE', 'P', pinning, [], false, fetchImpl);

    assert.equal(!outcome.ok && outcome.code, 'proofMismatch');
    assert.equal(asked.length, 1);
  });

  test("the server's refusal of the proof is passed on", async () => {
    const { pinning, pins } = fakePinning({ '192.168.0.5:5268': FP });
    const { fetchImpl } = proofServer('X', { proof: { status: 403, body: { error: 'No pairing code is waiting.', code: 'noCode' } } });

    const outcome = await pairByHand(server, 'K7QM4XPA9TRD', 'P', pinning, [OTHER_FP], false, fetchImpl);

    assert.deepEqual(outcome, { ok: false, error: 'No pairing code is waiting.', code: 'noCode' });
    assert.deepEqual(pins, [[OTHER_FP, FP], [OTHER_FP]]);
  });

  test('an address that shows no certificate is unreachable', async () => {
    const { pinning } = fakePinning({});

    const outcome = await pairByHand(server, 'K7QM4XPA9TRD', 'P', pinning, [], false, proofServer('X').fetchImpl);

    assert.equal(!outcome.ok && outcome.code, 'unreachable');
  });

  test('http:// only in development, then without a proof', async () => {
    const { fetchImpl, asked } = fakeFetch({ 'http://192.168.0.5:5267': PAIRED });

    const release = await pairByHand('http://192.168.0.5:5267', 'K7QM4XPA9TRD', 'P', fakePinning().pinning, [], false, fetchImpl);
    const development = await pairByHand('http://192.168.0.5:5267', 'K7QM4XPA9TRD', 'P', null, [], true, fetchImpl);

    assert.equal(!release.ok && release.code, 'notHttps');
    assert.equal(development.ok, true);
    assert.deepEqual(asked.map(a => a.url), ['http://192.168.0.5:5267/api/pair']);
  });
});

describe('manual code', () => {
  test('reads as the server does: capitals, no spaces or hyphens', () => {
    assert.equal(normalizeManualCode(' k7qm-4xpa 9trd '), 'K7QM4XPA9TRD');
  });

  test('twelve characters without 0, O, 1, I or L', () => {
    assert.equal(isManualCode('K7QM4XPA9TRD'), true);
    assert.equal(isManualCode('K7QM4XPA9TR'), false);
    for (const bad of ['0', 'O', '1', 'I', 'L']) assert.equal(isManualCode(`K7QM4XPA9TR${bad}`), false, bad);
  });

  test('the check code is the start of the fingerprint, as the panel shows it', () => {
    assert.equal(checkCodeOf('ab12cd34ef56' + '0'.repeat(52)), 'AB12 CD34 EF56');
  });
});

describe('needsNewPairing', () => {
  test('a pairing from before HTTPS has to be made again', () => {
    assert.equal(needsNewPairing({ server: 'http://192.168.0.5:5267' }, false), true);
    assert.equal(needsNewPairing({ server: 'https://192.168.0.5:5268', fingerprint: FP }, false), false);
  });

  test('a development pairing over plain HTTP is fine in a development build only', () => {
    assert.equal(needsNewPairing({ server: 'http://192.168.0.5:5267' }, true), false);
    assert.equal(needsNewPairing({ server: 'https://192.168.0.5:5268' }, true), true);
  });
});

describe('changedCertificate', () => {
  const rejected = (map: Record<string, string>) => (host: string, port: number) => map[`${host}:${port}`] ?? null;

  test('another certificate refused at the server: the computer has a new one', () => {
    assert.equal(changedCertificate('https://192.168.0.5:5268', FP, rejected({ '192.168.0.5:5268': OTHER_FP })), OTHER_FP);
  });

  test('nothing refused, refused elsewhere, or no pin: no change', () => {
    assert.equal(changedCertificate('https://192.168.0.5:5268', FP, rejected({})), null);
    assert.equal(changedCertificate('https://192.168.0.5:5268', FP, rejected({ '10.0.0.3:5268': OTHER_FP })), null);
    assert.equal(changedCertificate('https://192.168.0.5:5268', undefined, rejected({ '192.168.0.5:5268': OTHER_FP })), null);
    assert.equal(changedCertificate('http://192.168.0.5:5267', FP, rejected({ '192.168.0.5:5267': OTHER_FP })), null);
  });
});
