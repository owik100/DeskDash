import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isSection, settingsTabOf } from './sections.ts';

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
});
