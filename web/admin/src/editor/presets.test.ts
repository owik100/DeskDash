import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CatalogAction, CatalogKey } from '@protocol/types';

import { presetsFrom, shortCardName, startLevels } from './presets.ts';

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

  it('lists one entry per piece of data under its area, in a fixed order', () => {
    assert.deepEqual(
      presets.map(p => `${p.group} › ${p.label}`),
      [
        'CPU › Usage',
        'CPU › Temperature',
        'GPU 0 · RTX 4060 › Usage',
        'GPU 0 · RTX 4060 › Temperature',
        'GPU 0 · RTX 4060 › Name',
        'Audio › Volume',
        'Audio › Output',
        'Other › disk.free',
      ],
    );
  });

  it('sets the usual form, the data, the actions and fitting options', () => {
    assert.deepEqual(byId.get('audio.volume')!.widget, {
      kind: 'slider',
      title: 'Volume',
      bind: { value: 'audio.volume', set: 'audio.setVolume' },
    });
    assert.deepEqual(
      byId.get('cpu.temp')!.widget,
      { kind: 'gauge', title: 'CPU temp', bind: { value: 'cpu.temp' }, config: { warning: 80, critical: 90 } },
      'the unit comes from the data; the levels are a starting point',
    );
    assert.deepEqual(byId.get('cpu.usage')!.widget.config, { warning: 80, critical: 95 });
    assert.deepEqual(byId.get('cpu.usage')!.widget.bind, { value: 'cpu.usage', detail1: 'cpu.temp' }, 'with its temperature');
    assert.deepEqual(byId.get('gpu.0.usage')!.widget.bind, { value: 'gpu.0.usage', detail1: 'gpu.0.temp' });
    assert.deepEqual(byId.get('cpu.temp')!.widget.bind, { value: 'cpu.temp' });
    assert.equal(byId.get('disk.free')!.widget.config, undefined, 'no starting levels for other keys');
    assert.equal(byId.get('disk.free')!.widget.kind, 'gauge', 'a percentage is shown on a ring');
    assert.equal(byId.get('gpu.0.name')!.widget.kind, 'value');
    const fans = presetsFrom({ keys: [key('fan.speed', 'number', { unit: 'rpm' })], actions: [] });
    assert.equal(fans[0].widget.kind, 'value', 'a number without a known range has no ring');
    const used = presetsFrom({ keys: [key('ram.used', 'number', { unit: 'B', maxKey: 'ram.total' })], actions: [] });
    assert.equal(used[0].widget.kind, 'gauge', 'memory in use fills a ring up to the total');
  });

  it('knows the starting levels of CPU, RAM and GPU data', () => {
    assert.deepEqual(startLevels('cpu.usage'), { warning: 80, critical: 95 });
    assert.deepEqual(startLevels('gpu.1.temp'), { warning: 80, critical: 90 });
    assert.equal(startLevels('disk.free'), undefined);
  });

  it('leaves out what needs a missing action, and lists that are used by another widget', () => {
    assert.equal(byId.has('audio.muted'), false);
    assert.equal(byId.has('audio.devices'), false);
  });

  it('carries the state of the data, so the editor can say what needs setup', () => {
    assert.deepEqual([byId.get('cpu.temp')!.state, byId.get('cpu.temp')!.reason], ['needsSetup', 'Start LibreHardwareMonitor']);
    assert.equal(byId.get('cpu.usage')!.state, 'available', 'extra data that needs setup does not make the widget need it');
    const ram = presetsFrom({ keys: [key('ram.usage', 'number', { unit: '%' }), key('ram.used', 'number', { unit: 'B' })], actions: [] });
    assert.deepEqual(ram[0].widget.bind, { value: 'ram.usage', detail1: 'ram.used' }, 'only the extra data the PC has');
    assert.deepEqual(ram.map(p => p.id), ['ram.usage', 'ram.used'], 'extra data is still offered on its own');
  });
});

describe('shortCardName', () => {
  it('keeps the part that tells cards apart', () => {
    assert.equal(shortCardName('NVIDIA GeForce RTX 4060'), 'RTX 4060');
    assert.equal(shortCardName('AMD Radeon RX 7800 XT'), 'RX 7800 XT');
    assert.equal(shortCardName('Intel(R) UHD Graphics 770'), 'UHD Graphics 770');
  });
});
