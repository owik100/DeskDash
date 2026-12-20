import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DATA_SOURCES, changedSources, isDefault, sourceChange, sourceChanged, sourceDefaults, sourceErrors, sourcesOf, withSourceFields } from './data-sources.ts';
import { formFrom } from './settings-form.ts';

const saved = formFrom({
  server: { port: 5267, securePort: 5268 },
  libreHardwareMonitor: { dataUrl: 'http://localhost:8085/data.json', cpuFan: '' },
  demand: { httpLeaseSeconds: 30 },
  usb: { autoForward: false, adbPath: '' },
  logs: { writeToFile: true },
  network: { adapter: '', pingHost: '1.1.1.1' },
  browser: { enabled: false },
});

describe('data sources', () => {
  it('lists the network card, the ping, the CPU temperature and the CPU fan, in that order', () => {
    assert.deepEqual(
      DATA_SOURCES.map(s => s.id),
      ['networkCard', 'ping', 'cpuTemperature', 'cpuFan'],
    );
  });

  it('finds the sources of the data a widget shows, once each, in list order; actions and other data have none', () => {
    const ids = (keys: string[]) => sourcesOf(keys).map(s => s.id);
    assert.deepEqual(ids(['net.ping.time', 'net.ping.loss']), ['ping']);
    assert.deepEqual(ids(['net.ping.time', 'net.down']), ['networkCard', 'ping']);
    assert.deepEqual(ids(['net.up']), ['networkCard']);
    assert.deepEqual(ids(['net.adapter']), ['networkCard']);
    assert.deepEqual(ids(['cpu.temp', 'cpu.usage']), ['cpuTemperature']);
    assert.deepEqual(ids(['cpu.power']), ['cpuTemperature'], 'the CPU power comes from LibreHardwareMonitor too');
    assert.deepEqual(ids(['cpu.fan']), ['cpuFan']);
    assert.deepEqual(ids(['cpu.usage', 'gpu.0.temp', 'audio.volume', 'audio.setVolume', 'disk.c.usage']), []);
  });

  it('saves only the fields of the sources shown, trimmed; the ping alone leaves the network card as it is', () => {
    const form = { ...saved, pingHost: ' 192.168.0.1 ', networkAdapter: 'eth', dataUrl: '', port: '6000' };
    assert.deepEqual(sourceChange(form, ['ping']), { network: { pingHost: '192.168.0.1' } });
    assert.deepEqual(sourceChange(form, ['networkCard', 'ping']), { network: { adapter: 'eth', pingHost: '192.168.0.1' } });
    assert.deepEqual(sourceChange(form, ['cpuTemperature']), { libreHardwareMonitor: { dataUrl: '' } });
    const fan = { ...form, cpuFan: ' /lpc/it8689e/0/fan/0 ' };
    assert.deepEqual(sourceChange(fan, ['cpuFan']), { libreHardwareMonitor: { cpuFan: '/lpc/it8689e/0/fan/0' } }, 'the address stays as saved');
    assert.deepEqual(sourceChange(fan, ['cpuTemperature', 'cpuFan']), { libreHardwareMonitor: { dataUrl: '', cpuFan: '/lpc/it8689e/0/fan/0' } });
  });

  it('takes these sources\' fields from another form and keeps the rest, so a save or Revert leaves other edits', () => {
    const edited = { ...saved, pingHost: '8.8.8.8', networkAdapter: 'eth', dataUrl: '' };
    assert.deepEqual(withSourceFields(edited, saved, ['ping']), { ...edited, pingHost: '1.1.1.1' });
    assert.deepEqual(withSourceFields(edited, saved, ['networkCard', 'cpuTemperature']), { ...edited, networkAdapter: '', dataUrl: saved.dataUrl });
  });

  it('names every source with unsaved edits, so the editor asks before they are lost and another widget can tell of them', () => {
    assert.deepEqual(changedSources(saved, saved), []);
    assert.deepEqual(changedSources({ ...saved, pingHost: ' 1.1.1.1 ' }, saved), []);
    assert.deepEqual(changedSources({ ...saved, pingHost: '8.8.8.8', dataUrl: '', port: '6000' }, saved).map(s => s.id), ['ping', 'cpuTemperature']);
  });

  it('knows each source\'s default, as the server has it: automatic card, 1.1.1.1, LibreHardwareMonitor on its usual address', () => {
    assert.deepEqual(sourceDefaults('networkCard'), { networkAdapter: '' });
    assert.deepEqual(sourceDefaults('ping'), { pingHost: '1.1.1.1' });
    assert.deepEqual(sourceDefaults('cpuTemperature'), { dataUrl: 'http://localhost:8085/data.json' });
    assert.equal(isDefault(saved, 'ping'), true);
    assert.equal(isDefault({ ...saved, pingHost: ' 1.1.1.1 ' }, 'ping'), true);
    assert.equal(isDefault({ ...saved, pingHost: '8.8.8.8' }, 'ping'), false);
    assert.equal(isDefault({ ...saved, networkAdapter: 'eth' }, 'networkCard'), false);
    assert.equal(isDefault(saved, 'cpuTemperature'), true);
    assert.deepEqual(sourceDefaults('cpuFan'), { cpuFan: '' }, 'not chosen: only a fan named CPU');
    assert.equal(isDefault({ ...saved, cpuFan: '/lpc/a/0/fan/0' }, 'cpuFan'), false);
  });

  it("tells a change and a problem only in the sources shown, so another field can't block the Save", () => {
    const form = { ...saved, pingHost: 'not a host', networkAdapter: 'eth' };
    assert.equal(sourceChanged(form, saved, ['cpuTemperature']), false);
    assert.equal(sourceChanged(form, saved, ['networkCard']), true);
    assert.equal(sourceChanged({ ...saved, pingHost: ' 1.1.1.1 ' }, saved, ['ping']), false);
    const errors = { pingHost: 'bad', dataUrl: 'bad', port: 'bad' };
    assert.deepEqual(sourceErrors(errors, ['ping']), { pingHost: 'bad' });
    assert.deepEqual(sourceErrors(errors, ['networkCard']), {});
    assert.deepEqual(sourceErrors(errors, ['cpuTemperature', 'ping']), { pingHost: 'bad', dataUrl: 'bad' });
  });
});
