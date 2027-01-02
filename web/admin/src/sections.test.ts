import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { deviceAddress, deviceInAddress, isSection, settingsTabOf } from './sections.ts';

describe('sections in the address', () => {
  it('a section is its address, or its address with a part of the page after it', () => {
    assert.equal(isSection('#/settings', 'settings'), true);
    assert.equal(isSection('#/settings/sources', 'settings'), true);
    assert.equal(isSection('#/settingsx', 'settings'), false);
    assert.equal(isSection('#/status', 'settings'), false);
  });

  it('Settings opens on Data sources from its own address, else on Server', () => {
    assert.equal(settingsTabOf('#/settings/sources'), 'sources');
    assert.equal(settingsTabOf('#/settings'), 'server');
    assert.equal(settingsTabOf('#/settings/other'), 'server');
  });

  it('leads to a device in Devices and back', () => {
    assert.equal(isSection(deviceAddress('a/b 1'), 'devices'), true);
    assert.equal(deviceInAddress(deviceAddress('a/b 1')), 'a/b 1');
    assert.equal(deviceInAddress('#/devices'), undefined);
    assert.equal(deviceInAddress('#/devices/%'), undefined);
  });
});
