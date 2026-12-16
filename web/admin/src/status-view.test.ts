import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { appText, connectedBy, currentStep, memoryText, protocolText, setupSteps, sparkline } from './status-view.ts';

describe('setup steps', () => {
  it('starts at installing the app, with the server already done', () => {
    const steps = setupSteps({ pairedDevices: 0, cpuTemperature: 'needsSetup', cpuTemperatureSkipped: false, appInstalled: false });
    assert.deepEqual(steps.map(s => s.done), [true, false, false, false]);
    assert.equal(currentStep(steps)?.id, 'install');
  });

  it('counts install and pair as done once a device is paired', () => {
    const steps = setupSteps({ pairedDevices: 1, cpuTemperature: 'needsSetup', cpuTemperatureSkipped: false, appInstalled: false });
    assert.equal(currentStep(steps)?.id, 'cpuTemperature');
  });

  it('the app step ticks when the user says the app is installed, before any pairing; pairing comes next', () => {
    const steps = setupSteps({ pairedDevices: 0, cpuTemperature: 'needsSetup', cpuTemperatureSkipped: false, appInstalled: true });
    assert.deepEqual(steps.map(s => s.done), [true, true, false, false]);
    assert.equal(currentStep(steps)?.id, 'pair');
  });

  it('is finished when the CPU temperature is read, skipped, or impossible here', () => {
    for (const cpu of [
      { cpuTemperature: 'available' as const, cpuTemperatureSkipped: false },
      { cpuTemperature: 'needsSetup' as const, cpuTemperatureSkipped: true },
      { cpuTemperature: 'unsupported' as const, cpuTemperatureSkipped: false },
    ]) {
      assert.equal(currentStep(setupSteps({ pairedDevices: 2, appInstalled: false, ...cpu })), undefined);
    }
  });
});

describe('status details', () => {
  it('tells a cable from Wi-Fi by the address', () => {
    assert.equal(connectedBy('127.0.0.1'), 'USB cable');
    assert.equal(connectedBy('::1'), 'USB cable');
    assert.equal(connectedBy('::ffff:127.0.0.1'), 'USB cable');
    assert.equal(connectedBy('192.168.0.23'), 'Wi-Fi');
    assert.equal(connectedBy(undefined), undefined);
  });

  it('writes memory in GB', () => {
    assert.equal(memoryText(19.5 * 1024 ** 3, 32 * 1024 ** 3), '20 of 32 GB');
    assert.equal(memoryText(3.25 * 1024 ** 3, 8 * 1024 ** 3), '3.3 of 8.0 GB');
    assert.equal(memoryText(null, 8), undefined);
  });

  it('draws a steady value as a flat line in the middle, not as noise', () => {
    assert.equal(sparkline([50, 50, 50], 100, 30), '0,15 50,15 100,15');
    const wobbly = sparkline([50, 51, 50], 100, 30).split(' ').map(p => Number(p.split(',')[1]));
    assert.ok(Math.max(...wobbly) - Math.min(...wobbly) < 2);
    assert.equal(sparkline([], 100, 30), '');
  });
});

describe('versions', () => {
  it('gives one protocol, or the range the server takes', () => {
    assert.equal(protocolText(1, 1), 'protocol 1');
    assert.equal(protocolText(1, 2), 'protocol 1–2');
  });

  it("names a device's app and protocol, or only the protocol", () => {
    assert.equal(appText('0.1.0', 1), 'App 0.1.0 · protocol 1');
    assert.equal(appText(undefined, 1), 'protocol 1');
    assert.equal(appText('0.1.0', undefined), undefined);
  });
});
