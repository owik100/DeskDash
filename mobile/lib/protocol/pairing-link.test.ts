/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { PAIR_PAGE, androidAppLink, appLink, browserAppLink, formatManualCode, fromParams, maskManualCode, pairingLink, parsePairingLink } from './pairing-link.ts';

const fingerprint = 'ab'.repeat(32);
/** 26 characters of base32, as POST /api/admin/pairing gives. */
const longCode = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const code = { code: longCode, fingerprint };

describe('pairing link', () => {
  test('points to the GitHub page, with the code, the fingerprint and every address after "#"', () => {
    assert.equal(
      pairingLink(code, ['https://192.168.0.5:5268', 'https://192.168.1.7:5268']),
      `https://owik100.github.io/DeskDash/pair/#pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268,192.168.1.7:5268`,
    );
  });

  test('in development adds the plain HTTP port in "dev"', () => {
    assert.equal(
      pairingLink({ ...code, devPort: 5267 }, ['https://192.168.0.5:5268']),
      `${PAIR_PAGE}#pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268&dev=5267`,
    );
  });

  test('with browser access on, the link marks it and the page offers the browser client', () => {
    const link = pairingLink({ ...code, browser: true }, ['https://192.168.0.5:5268', 'https://10.0.0.3:5268'])!;

    assert.equal(
      link,
      `${PAIR_PAGE}#pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268,10.0.0.3:5268&web=1`,
    );
    const parsed = parsePairingLink(link)!;
    assert.deepEqual(parsed, {
      code: longCode,
      servers: ['https://192.168.0.5:5268', 'https://10.0.0.3:5268'],
      fingerprint,
      browser: true,
    });

    const browserLink = browserAppLink(parsed);
    assert.equal(browserLink, `https://192.168.0.5:5268/app#pair=${longCode}&fp=${fingerprint}`);
    assert.deepEqual(parsePairingLink(browserLink), {
      code: longCode,
      servers: ['https://192.168.0.5:5268'],
      fingerprint,
    });
    assert.equal(appLink(parsed), `deskdash://pair?pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268,10.0.0.3:5268`);
  });

  test('the browser link reads with a trailing slash too', () => {
    assert.deepEqual(parsePairingLink(`https://192.168.0.5:5268/app/#pair=${longCode}&fp=${fingerprint}`), {
      code: longCode,
      servers: ['https://192.168.0.5:5268'],
      fingerprint,
    });
  });

  test('without an https address there is no link', () => {
    assert.equal(pairingLink(code, []), null);
    assert.equal(pairingLink(code, ['not an address']), null);
    assert.equal(pairingLink(code, ['http://192.168.0.5:5267']), null);
  });

  test('the app reads back what the panel writes', () => {
    const link = pairingLink({ ...code, devPort: 5267 }, ['https://192.168.0.5:5268', 'https://192.168.1.7:5268', 'https://localhost:5268'])!;

    assert.deepEqual(parsePairingLink(link), {
      code: longCode,
      servers: ['https://192.168.0.5:5268', 'https://192.168.1.7:5268', 'https://localhost:5268'],
      fingerprint,
      devPort: 5267,
    });
  });

  test("the page's link into the app carries the same", () => {
    const link = parsePairingLink(pairingLink(code, ['https://192.168.0.5:5268', 'https://10.0.0.3:5268'])!)!;

    const opened = appLink(link);

    assert.equal(opened, `deskdash://pair?pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268,10.0.0.3:5268`);
    assert.deepEqual(parsePairingLink(opened), link);
  });

  test('on Android the page opens the app through an intent, with the download page when the app is missing', () => {
    const link = { code: longCode, servers: ['https://192.168.0.5:5268'], fingerprint };

    assert.equal(
      androidAppLink(link),
      `intent://pair?pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268#Intent;scheme=deskdash;package=io.github.owik100.deskdash;` +
        'S.browser_fallback_url=https%3A%2F%2Fgithub.com%2Fowik100%2FDeskDash%2Freleases%3Fq%3DAndroid%26expanded%3Dtrue;end',
    );
  });

  test("the app's screen parameters read like the link (deskdash://pair?… opened by the page)", () => {
    const params: Record<string, string> = { pair: longCode, fp: fingerprint, a: '192.168.0.5:5268' };

    assert.deepEqual(fromParams(name => params[name], null), { code: longCode, servers: ['https://192.168.0.5:5268'], fingerprint });
  });

  test("a link to the server's own page still reads, its address first", () => {
    assert.deepEqual(parsePairingLink(`https://192.168.0.5:5268/app?pair=${longCode}&fp=${fingerprint}&a=192.168.1.7:5268`), {
      code: longCode,
      servers: ['https://192.168.0.5:5268', 'https://192.168.1.7:5268'],
      fingerprint,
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
      `${PAIR_PAGE}#pair=${longCode}&fp=${fingerprint}`,
      `${PAIR_PAGE}#fp=${fingerprint}&a=192.168.0.5:5268`,
      `https://192.168.0.5:5268/app#pair=${longCode}&fp=abc`,
      `https://example.com/pair/#pair=${longCode}&fp=${fingerprint}&a=192.168.0.5:5268`,
    ]) {
      assert.equal(parsePairingLink(text), null, text);
    }
  });

  test('bad or repeated extra addresses are skipped', () => {
    assert.deepEqual(parsePairingLink(`${PAIR_PAGE}#pair=1&a=,192.168.0.5:5268,192.168.0.5:5268,%zz,192.168.1.7:5268`), {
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

describe('maskManualCode', () => {
  test('fills twelve slots in groups of four', () => {
    assert.equal(maskManualCode(''), '____-____-____');
    assert.equal(maskManualCode('K7QM4'), 'K7QM-4___-____');
    assert.equal(maskManualCode('K7QM4XPA9TRD'), 'K7QM-4XPA-9TRD');
  });
});
