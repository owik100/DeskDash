import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SettingsValues } from './admin-types.ts';
import { changesTheAddress, formFrom, isChanged, parseNumber, toSettings, validate } from './settings-form.ts';

const SAVED: SettingsValues = {
  server: { port: 5267 },
  libreHardwareMonitor: { dataUrl: 'http://localhost:8085/data.json' },
  demand: { httpLeaseSeconds: 30 },
  usb: { autoForward: false, adbPath: '' },
  logs: { writeToFile: true },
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
      toSettings({ port: ' 6000 ', dataUrl: ' http://localhost:9000/data.json ', usbAutoForward: true, adbPath: ' D:/sdk ' }),
      {
        server: { port: 6000 },
        libreHardwareMonitor: { dataUrl: 'http://localhost:9000/data.json' },
        usb: { autoForward: true, adbPath: 'D:/sdk' },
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
  });

  it('says when phones need the new address', () => {
    assert.equal(changesTheAddress({ ...saved, dataUrl: '' }, saved), false);
    assert.equal(changesTheAddress({ ...saved, port: '6000' }, saved), true);
  });
});
