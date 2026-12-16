import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SettingsValues } from './admin-types.ts';
import { adapterChoices, changesTheAddress, formFrom, isChanged, parseNumber, toSettings, validate } from './settings-form.ts';

const SAVED: SettingsValues = {
  server: { port: 5267 },
  libreHardwareMonitor: { dataUrl: 'http://localhost:8085/data.json' },
  demand: { httpLeaseSeconds: 30 },
  usb: { autoForward: false, adbPath: '' },
  logs: { writeToFile: true },
  network: { adapter: '', pingHost: '1.1.1.1' },
};

describe('validate', () => {
  const valid = formFrom(SAVED);

  it('accepts the saved settings', () => {
    assert.deepEqual(validate(valid), {});
  });

  it('finds every problem, as the server would', () => {
    assert.deepEqual(Object.keys(validate({ ...valid, port: '70000', dataUrl: 'ftp://pc/data.json' })).sort(), ['dataUrl', 'port']);
    assert.ok(validate({ ...valid, port: '52.5' }).port);
    assert.ok(validate({ ...valid, port: '' }).port);
  });

  it('takes a host name or an IP address to ping, or nothing (turned off); not a web address', () => {
    // The same table as tests/DeskDash.Server.Tests/Api/SettingsRulesTests.cs (PingHostTests): panel and server agree.
    for (const host of [' router.local ', '', '1.1.1.1', 'router.local', 'ROUTER.Local', 'localhost', 'my_host', 'under_score.com', 'fe80::1', '::1', '2606:4700:4700::1111', 'example.com.']) assert.equal(validate({ ...valid, pingHost: host }).pingHost, undefined, host);
    for (const host of ['http://example.com', 'not a host', 'a/b', '-x.com', 'x-.com', '1.2.3.4:27015', 'dead:beef', ':::::', '1::2::3', 'fe80::1%12', '[::1]', 'zażółć.pl', 'a'.repeat(254)]) assert.ok(validate({ ...valid, pingHost: host }).pingHost, host);
  });

  it('allows an empty address (turned off)', () => {
    assert.deepEqual(validate({ ...valid, dataUrl: ' ', port: '6000' }), {});
  });

  it('reads numbers as typed', () => {
    assert.equal(parseNumber(' 2,5 '), 2.5);
    assert.equal(parseNumber('52.5'), 52.5);
    assert.equal(parseNumber(''), undefined);
    assert.equal(parseNumber('abc'), undefined);
  });
});

describe('toSettings', () => {
  it('sends only what the Settings tab edits: demand stays as saved', () => {
    assert.deepEqual(
      toSettings({
        port: ' 6000 ',
        dataUrl: ' http://localhost:9000/data.json ',
        usbAutoForward: true,
        adbPath: ' D:/sdk ',
        networkAdapter: ' {abc} ',
        pingHost: ' 192.168.0.1 ',
      }),
      {
        server: { port: 6000 },
        libreHardwareMonitor: { dataUrl: 'http://localhost:9000/data.json' },
        usb: { autoForward: true, adbPath: 'D:/sdk' },
        network: { adapter: '{abc}', pingHost: '192.168.0.1' },
      },
    );
  });
});

describe('isChanged and changesTheAddress', () => {
  const saved = formFrom(SAVED);

  it('compares what would be saved, not how it is typed', () => {
    assert.equal(isChanged({ ...saved, port: ' 5267.0 ' }, saved), false);
    assert.equal(isChanged({ ...saved, dataUrl: '' }, saved), true);
    assert.equal(isChanged({ ...saved, usbAutoForward: true }, saved), true);
    assert.equal(isChanged({ ...saved, adbPath: '  ' }, saved), false);
    assert.equal(isChanged({ ...saved, networkAdapter: 'eth' }, saved), true);
    assert.equal(isChanged({ ...saved, networkAdapter: ' ' }, saved), false);
    assert.equal(isChanged({ ...saved, pingHost: ' 1.1.1.1 ' }, saved), false);
    assert.equal(isChanged({ ...saved, pingHost: '8.8.8.8' }, saved), true);
  });

  it('says when phones need the new address', () => {
    assert.equal(changesTheAddress({ ...saved, dataUrl: '' }, saved), false);
    assert.equal(changesTheAddress({ ...saved, port: '6000' }, saved), true);
  });
});

describe('adapterChoices', () => {
  const ethernet = { id: 'eth', name: 'Ethernet', description: 'Realtek 2.5GbE', connected: true, hardware: true };
  const wifi = { id: 'wifi', name: 'Wi-Fi', description: 'Intel AX201', connected: false, hardware: true };

  it('offers automatic first, then the cards with their device, saying which are not connected', () => {
    assert.deepEqual(adapterChoices([ethernet, wifi], ''), [
      { value: '', label: 'Automatic (connected network cards)' },
      { value: 'eth', label: 'Ethernet — Realtek 2.5GbE' },
      { value: 'wifi', label: 'Wi-Fi — Intel AX201 (not connected)' },
    ]);
  });

  it('keeps a saved card that is gone, so saving does not lose it', () => {
    assert.deepEqual(adapterChoices([ethernet], 'old-id').slice(-1), [{ value: 'old-id', label: 'old-id (not found)' }]);
    assert.equal(adapterChoices([ethernet], 'eth').length, 2);
  });

  it('a card without a description shows its name only', () => {
    assert.equal(adapterChoices([{ ...ethernet, description: '' }], '')[1].label, 'Ethernet');
  });
});
