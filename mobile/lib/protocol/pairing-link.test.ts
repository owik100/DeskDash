/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { formatManualCode, pairingLink, parsePairingLink } from './pairing-link.ts';

const fingerprint = 'ab'.repeat(32);
/** 26 characters of base32, as POST /api/admin/pairing gives. */
const longCode = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const code = { code: longCode, fingerprint };

describe('pairing link', () => {
  test('carries the long code and the certificate fingerprint; the other addresses go in "a"', () => {
    assert.equal(
      pairingLink(code, ['https://192.168.0.5:5268', 'https://192.168.1.7:5268']),
      `https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}&a=192.168.1.7:5268`,
    );
  });

  test('one address: no "a"', () => {
    assert.equal(pairingLink(code, ['https://192.168.0.5:5268']), `https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}`);
  });

  test('in development adds the plain HTTP port in "dev"', () => {
    assert.equal(
      pairingLink({ ...code, devPort: 5267 }, ['https://192.168.0.5:5268']),
      `https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}&dev=5267`,
    );
  });

  test('without an address there is no link', () => {
    assert.equal(pairingLink(code, []), null);
    assert.equal(pairingLink(code, ['not an address']), null);
  });

  test('the app reads back what the panel writes', () => {
    const link = pairingLink({ ...code, devPort: 5267 }, ['https://192.168.0.5:5268', 'https://192.168.1.7:5268', 'https://10.0.0.3:5268'])!;

    assert.deepEqual(parsePairingLink(link), {
      code: longCode,
      servers: ['https://192.168.0.5:5268', 'https://192.168.1.7:5268', 'https://10.0.0.3:5268'],
      fingerprint,
      devPort: 5267,
    });
  });

  test('a link from a server before HTTPS still reads: six digits, no fingerprint', () => {
    assert.deepEqual(parsePairingLink('http://192.168.0.5:5267/app?pair=000123'), { code: '000123', servers: ['http://192.168.0.5:5267'] });
  });

  test('other QR codes are not pairing links', () => {
    for (const text of [
      'hello',
      'https://example.com/',
      'https://192.168.0.5:5268/app',
      'https://192.168.0.5:5268/app?pair=ab-c',
      'https://192.168.0.5:5268/other?pair=123456',
      'ftp://192.168.0.5/app?pair=123456',
      `https://192.168.0.5:5268/app?pair=${longCode}&fp=abc`,
      `https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}&dev=0`,
      `https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}&dev=x`,
    ]) {
      assert.equal(parsePairingLink(text), null, text);
    }
  });

  test('bad or repeated extra addresses are skipped', () => {
    assert.deepEqual(parsePairingLink('https://192.168.0.5:5268/app?pair=1&a=,192.168.0.5:5268,%zz,192.168.1.7:5268'), {
      code: '1',
      servers: ['https://192.168.0.5:5268', 'https://192.168.1.7:5268'],
    });
  });
});

describe('formatManualCode', () => {
  test('groups the manual code in fours', () => {
    assert.equal(formatManualCode('K7QM4XPA9TRD'), 'K7QM-4XPA-9TRD');
  });
});
