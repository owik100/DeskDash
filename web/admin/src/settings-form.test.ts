import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CatalogKey } from '@protocol/types';

import type { SettingsValues } from './admin-types.ts';
import { changesTheAddress, formFrom, isChanged, parseNumber, thresholdField, toSettings, validate } from './settings-form.ts';

const number = (key: string, unit?: string): CatalogKey => ({
  key,
  type: 'number',
  description: `about ${key}`,
  ...(unit ? { unit } : {}),
  cost: 'cheap',
  state: 'available',
});

const CATALOG: CatalogKey[] = [
  number('cpu.usage', '%'),
  number('cpu.temp', '°C'),
  number('audio.volume', '%'),
  number('gpu.0.temp', '°C'),
  number('net.speed', 'MB/s'),
  { key: 'gpu.0.name', type: 'string', description: 'name', cost: 'cheap', state: 'available' },
];

const SAVED: SettingsValues = {
  server: { port: 5267 },
  libreHardwareMonitor: { dataUrl: 'http://localhost:8085/data.json' },
  thresholds: { 'cpu.usage': { warning: 80, critical: 95 }, 'gpu.1.temp': { warning: 70, critical: 90 } },
  demand: { httpLeaseSeconds: 30 },
};

describe('formFrom', () => {
  it('has a row for every load and temperature, then saved keys not in the catalog', () => {
    const form = formFrom(SAVED, CATALOG);

    assert.deepEqual(
      form.thresholds.map(r => r.key),
      ['cpu.usage', 'cpu.temp', 'gpu.0.temp', 'gpu.1.temp'],
    );
    assert.deepEqual(form.thresholds[0], { key: 'cpu.usage', description: 'about cpu.usage', unit: '%', warning: '80', critical: '95' });
    assert.deepEqual(form.thresholds[1], { key: 'cpu.temp', description: 'about cpu.temp', unit: '°C', warning: '', critical: '' });
    assert.deepEqual(form.thresholds[3], { key: 'gpu.1.temp', warning: '70', critical: '90' });
    assert.equal(form.port, '5267');
  });
});

describe('validate', () => {
  const valid = formFrom(SAVED, CATALOG);

  it('accepts the saved settings', () => {
    assert.deepEqual(validate(valid), {});
  });

  it('finds every problem, as the server would', () => {
    const errors = validate({
      ...valid,
      port: '70000',
      dataUrl: 'ftp://pc/data.json',
      thresholds: [
        { key: 'cpu.usage', warning: '95', critical: '80' },
        { key: 'cpu.temp', warning: '80', critical: '' },
        { key: 'gpu.0.temp', warning: 'hot', critical: '90' },
      ],
    });

    assert.deepEqual(Object.keys(errors).sort(), [
      'dataUrl',
      'port',
      thresholdField('cpu.temp'),
      thresholdField('cpu.usage'),
      thresholdField('gpu.0.temp'),
    ]);
    assert.match(errors[thresholdField('cpu.temp')]!, /both/);
  });

  it('allows an empty address (turned off) and a decimal comma', () => {
    assert.deepEqual(validate({ ...valid, dataUrl: ' ', port: '6000' }), {});
    assert.equal(parseNumber('2,5'), 2.5);
    assert.equal(parseNumber('52.5'), 52.5);
    assert.equal(parseNumber(''), undefined);
  });

  it('refuses a port that is not whole', () => {
    assert.ok(validate({ ...valid, port: '52.5' }).port);
  });
});

describe('toSettings', () => {
  it('sends only rows with both numbers, and leaves demand out', () => {
    const form = formFrom(SAVED, CATALOG);
    form.thresholds[0] = { ...form.thresholds[0]!, warning: '', critical: '' };
    form.thresholds[1] = { ...form.thresholds[1]!, warning: '75', critical: '90' };

    assert.deepEqual(toSettings({ ...form, dataUrl: ' http://localhost:9000/data.json ' }), {
      server: { port: 5267 },
      libreHardwareMonitor: { dataUrl: 'http://localhost:9000/data.json' },
      thresholds: { 'cpu.temp': { warning: 75, critical: 90 }, 'gpu.1.temp': { warning: 70, critical: 90 } },
    });
  });
});

describe('isChanged and changesTheAddress', () => {
  const saved = formFrom(SAVED, CATALOG);

  it('compares what would be saved, not how it is typed', () => {
    assert.equal(isChanged({ ...saved, port: ' 5267.0 ' }, saved), false);
    assert.equal(isChanged({ ...saved, dataUrl: '' }, saved), true);
    const thresholds = saved.thresholds.map(r => (r.key === 'cpu.usage' ? { ...r, warning: '81' } : r));
    assert.equal(isChanged({ ...saved, thresholds }, saved), true);
  });

  it('says when phones need the new address', () => {
    assert.equal(changesTheAddress({ ...saved, dataUrl: '' }, saved), false);
    assert.equal(changesTheAddress({ ...saved, port: '6000' }, saved), true);
  });
});
