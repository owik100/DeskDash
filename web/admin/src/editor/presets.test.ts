import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CatalogAction, CatalogKey } from '@protocol/types';

import { presetsFrom, shortCardName } from './presets.ts';

const key = (k: string, type: CatalogKey['type'], extra: Partial<CatalogKey> = {}): CatalogKey => ({
  key: k,
  type,
  description: `About ${k}`,
  cost: 'cheap',
  state: 'available',
  ...extra,
});
const action = (id: string): CatalogAction => ({ id, description: id, state: 'available' });

const catalog = {
  keys: [
    key('cpu.usage', 'number', { unit: '%' }),
    key('cpu.temp', 'number', { unit: '°C', state: 'needsSetup', reason: 'Start LibreHardwareMonitor' }),
    key('gpu.0.temp', 'number', { unit: '°C' }),
    key('gpu.0.usage', 'number', { unit: '%' }),
    key('gpu.0.name', 'string'),
    key('audio.volume', 'number', { unit: '%' }),
    key('audio.devices', 'list'),
    key('audio.device', 'object'),
    key('disk.free', 'number', { unit: '%' }),
  ],
  actions: [action('audio.setVolume'), action('audio.setDefaultDevice')],
};

describe('presetsFrom', () => {
  const presets = presetsFrom(catalog, { '0': 'NVIDIA GeForce RTX 4060' });
  const byId = new Map(presets.map(p => [p.id, p]));

  it('offers ready-made widgets for what the catalog has, in a fixed order', () => {
    assert.deepEqual(
      presets.map(p => p.label),
      [
        'CPU usage',
        'CPU temperature',
        'GPU 0 usage, RTX 4060',
        'GPU 0 temperature, RTX 4060',
        'Volume',
        'Audio output',
        'gpu.0.name',
        'disk.free',
      ],
    );
  });

  it('sets the kind, the data, the actions and fitting options', () => {
    assert.deepEqual(byId.get('audio.volume')!.widget, {
      kind: 'slider',
      title: 'Volume',
      bind: { value: 'audio.volume', set: 'audio.setVolume' },
    });
    assert.deepEqual(byId.get('cpu.temp')!.widget.config, { unit: '°C' });
    assert.equal(byId.get('disk.free')!.widget.kind, 'gauge', 'a percentage is shown on a ring');
    assert.equal(byId.get('gpu.0.name')!.widget.kind, 'value');
  });

  it('leaves out what needs a missing action, and lists that are used by another widget', () => {
    assert.equal(byId.has('audio.muted'), false);
    assert.equal(byId.has('audio.devices'), false);
  });

  it('carries the state of the data, so the editor can say what needs setup', () => {
    assert.deepEqual([byId.get('cpu.temp')!.state, byId.get('cpu.temp')!.reason], ['needsSetup', 'Start LibreHardwareMonitor']);
    assert.equal(byId.get('cpu.usage')!.group, 'CPU');
    assert.equal(byId.get('disk.free')!.group, 'Other');
  });
});

describe('shortCardName', () => {
  it('keeps the part that tells cards apart', () => {
    assert.equal(shortCardName('NVIDIA GeForce RTX 4060'), 'RTX 4060');
    assert.equal(shortCardName('AMD Radeon RX 7800 XT'), 'RX 7800 XT');
    assert.equal(shortCardName('Intel(R) UHD Graphics 770'), 'UHD Graphics 770');
  });
});
