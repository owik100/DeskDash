import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { dashboardSwitch, LOCKED_BY_PC, shownDashboard } from './dashboard-switch.ts';

const items = [
  { id: 'main', name: 'Main', profile: 'phone-portrait', pages: 1 },
  { id: 'games', name: 'Games', profile: 'phone-landscape', pages: 3 },
];

describe('the dashboard a device shows', () => {
  test('is the one set in the panel, then the chosen one, then the first', () => {
    assert.equal(shownDashboard({ items, assigned: 'games' }, 'main')?.id, 'games');
    assert.equal(shownDashboard({ items, assigned: 'gone' }, 'games')?.id, 'games');
    assert.equal(shownDashboard({ items }, 'gone')?.id, 'main');
    assert.equal(shownDashboard({ items: [] }, 'main'), undefined);
  });
});

describe('the button that changes the dashboard', () => {
  test('is not there without a choice', () => {
    assert.equal(dashboardSwitch(null, '', true), null);
    assert.equal(dashboardSwitch({ items: items.slice(0, 1) }, '', true), null);
    assert.equal(dashboardSwitch({ items: items.slice(0, 1), assigned: 'main' }, '', true), null);
  });

  test('lists the dashboards with the open one', () => {
    assert.deepEqual(dashboardSwitch({ items }, 'games', true), {
      items: [
        { id: 'main', label: 'Main', detail: '1 page' },
        { id: 'games', label: 'Games', detail: '3 pages, sideways' },
      ],
      current: 'games',
    });
  });

  test('is locked while the panel decides, and while the PC is away', () => {
    const set = dashboardSwitch({ items, assigned: 'games' }, 'main', true);
    assert.equal(set?.locked, LOCKED_BY_PC);
    assert.equal(set?.current, 'games');
    assert.equal(dashboardSwitch({ items, assigned: 'games' }, 'main', false)?.locked, LOCKED_BY_PC);
    assert.match(dashboardSwitch({ items }, 'main', false)?.locked ?? '', /not connected/);
    // One set in the panel and deleted since decides nothing.
    assert.equal(dashboardSwitch({ items, assigned: 'gone' }, 'main', true)?.locked, undefined);
  });
});
