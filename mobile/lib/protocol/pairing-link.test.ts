/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { pairingLink, parsePairingLink } from './pairing-link.ts';

describe('pairing link', () => {
  test('the first address is the link, the others go in "a"', () => {
    assert.equal(
      pairingLink('123456', ['http://192.168.0.5:5267', 'http://192.168.1.7:5267']),
      'http://192.168.0.5:5267/app?pair=123456&a=192.168.1.7:5267',
    );
  });

  test('one address: no "a"', () => {
    assert.equal(pairingLink('012345', ['http://192.168.0.5:5267']), 'http://192.168.0.5:5267/app?pair=012345');
  });

  test('without an address there is no link', () => {
    assert.equal(pairingLink('123456', []), null);
    assert.equal(pairingLink('123456', ['not an address']), null);
  });

  test('reads back what it writes', () => {
    const link = pairingLink('123456', ['http://192.168.0.5:5267', 'http://192.168.1.7:5267', 'http://10.0.0.3:5267'])!;

    assert.deepEqual(parsePairingLink(link), {
      code: '123456',
      servers: ['http://192.168.0.5:5267', 'http://192.168.1.7:5267', 'http://10.0.0.3:5267'],
    });
  });

  test('a code with a leading zero stays as it is', () => {
    assert.equal(parsePairingLink('http://192.168.0.5:5267/app?pair=000123')?.code, '000123');
  });

  test('other QR codes are not pairing links', () => {
    for (const text of [
      'hello',
      'https://example.com/',
      'http://192.168.0.5:5267/app',
      'http://192.168.0.5:5267/app?pair=abc',
      'http://192.168.0.5:5267/other?pair=123456',
      'ftp://192.168.0.5/app?pair=123456',
    ]) {
      assert.equal(parsePairingLink(text), null, text);
    }
  });

  test('bad or repeated extra addresses are skipped', () => {
    assert.deepEqual(parsePairingLink('http://192.168.0.5:5267/app?pair=1&a=,192.168.0.5:5267,%zz,192.168.1.7:5267'), {
      code: '1',
      servers: ['http://192.168.0.5:5267', 'http://192.168.1.7:5267'],
    });
  });
});
