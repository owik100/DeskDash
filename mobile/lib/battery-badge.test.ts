import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { batteryBadge } from './battery-badge.ts';

describe('batteryBadge', () => {
  it('shows the rounded percent; the tone follows the shown number', () => {
    assert.deepEqual(batteryBadge(0.87, false), { text: '87%', tone: 'normal', icon: 'battery.75percent' });
    assert.equal(batteryBadge(0.195, false)?.text, '20%');
    assert.equal(batteryBadge(0.195, false)?.tone, 'normal');
    assert.equal(batteryBadge(0.19, false)?.tone, 'warning');
    assert.equal(batteryBadge(0.1, false)?.tone, 'warning');
    assert.equal(batteryBadge(0.09, false)?.tone, 'critical');
    assert.equal(batteryBadge(1, false)?.icon, 'battery.100percent');
    assert.equal(batteryBadge(0, false)?.icon, 'battery.0percent');
  });

  it('charging: the bolt, no warning colors', () => {
    assert.deepEqual(batteryBadge(0.05, true), { text: '5%', tone: 'charging', icon: 'battery.100percent.bolt' });
  });

  it('unknown level: nothing', () => {
    for (const level of [-1, NaN, 1.5]) assert.equal(batteryBadge(level, false), null);
  });
});
