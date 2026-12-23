import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DashboardWidget } from '../protocol/types';
import type { TextStorage } from '../saved-dashboard.ts';
import { createLimitAlerts, limitAlertText, tellingWidgets, type LimitAlertStore } from './limit-alerts.ts';
import type { PlanLimits } from './limits.ts';

const NOW = 1_800_000_000;
const MS = NOW * 1000;
const RESET = NOW + 3600;

function memory(): TextStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: async key => items.get(key) ?? null, setItem: async (key, value) => void items.set(key, value), removeItem: async key => void items.delete(key) };
}

const widget = (config: DashboardWidget['config'] = {}, id = 'w'): DashboardWidget => ({
  id, kind: 'claude', bind: { value: 'claude.limits' }, config: { alert: 'warning', warningAt: 80, criticalAt: 90, ...config },
});
const limits = (five: number | null, seven: number | null = 10, resetsAt: number | null = RESET): PlanLimits => ({
  windows: [{ minutes: 300, used: five, resetsAt }, { minutes: 10_080, used: seven, resetsAt: NOW + 86_400 }],
  problem: null,
});
const shown = (store: LimitAlertStore) => [...store.alerts().values()].map(a => [a.name, a.level, a.used]);

describe('the messages about the limits', () => {
  it('come once for each level reached', async () => {
    const store = createLimitAlerts(memory());
    await store.check('a', widget(), limits(79), MS);
    assert.deepEqual(shown(store), []);
    await store.check('a', widget(), limits(80), MS);
    assert.deepEqual([...store.alerts()], [
      ['limit/claude/5h', { service: 'claude', ref: 'a/w', name: '5h', level: 'warning', used: 80, resetsAt: RESET, ringUntil: MS + 4000 }],
    ]);
    // Not tapped away: it follows the readings without another sound.
    await store.check('a', widget(), limits(84), MS + 300_000);
    assert.deepEqual([shown(store), store.alerts().get('limit/claude/5h')!.ringUntil], [[['5h', 'warning', 84]], MS + 4000]);
    store.dismiss('limit/claude/5h');
    await store.check('a', widget(), limits(86), MS + 600_000);
    assert.deepEqual(shown(store), []);
    await store.check('a', widget(), limits(91), MS + 900_000);
    assert.deepEqual([shown(store), store.alerts().get('limit/claude/5h')!.ringUntil], [[['5h', 'critical', 91]], MS + 904_000]);
  });

  it('are not said again after the app was closed, but are once the limit has started again', async () => {
    const storage = memory();
    await createLimitAlerts(storage).check('a', widget(), limits(85), MS);
    const again = createLimitAlerts(storage);
    await again.check('a', widget(), limits(86), MS + 60_000);
    assert.deepEqual(shown(again), []);
    // The app was closed over the reset, and the limit is at the level already.
    await again.check('a', widget(), limits(82, 10, RESET + 18_000), MS + 7_200_000);
    assert.deepEqual(shown(again), [['5h', 'warning', 82]]);
  });

  it('go when the limit starts again or falls under its level', async () => {
    const store = createLimitAlerts(memory());
    await store.check('a', widget(), limits(85), MS);
    await store.check('a', widget(), limits(null, 10, null), RESET * 1000 + 1000);
    assert.deepEqual(shown(store), []);
    await store.check('a', widget(), limits(85, 10, RESET + 18_000), RESET * 1000 + 2000);
    await store.check('a', widget({ warningAt: 88 }), limits(85, 10, RESET + 18_000), RESET * 1000 + 3000);
    assert.deepEqual(shown(store), []);
  });

  it('are about each limit on its own, at the levels chosen and without a sound when it is off', async () => {
    const store = createLimitAlerts(memory());
    await store.check('a', widget({ alert: 'critical', alertSound: false }), limits(85, 95), MS);
    assert.deepEqual(shown(store), [['7d', 'critical', 95]]);
    assert.equal([...store.alerts().values()][0].ringUntil, undefined);
    await store.check('a', widget({ alert: 'critical' }), { windows: [], problem: 'noAnswer' }, MS);
    assert.equal(store.alerts().size, 1, 'no answer now says nothing new');
  });

  it('come from the first widget of each plan that has them on', () => {
    const page = (id: string, ...widgets: DashboardWidget[]) => ({ id, name: id, widgets });
    const codex: DashboardWidget = { id: 'c', kind: 'codex', bind: { value: 'codex.limits' }, config: { alert: 'critical' } };
    const reading: DashboardWidget = { id: 'r', kind: 'gauge', bind: { value: 'claude.5h.used' } };
    const pages = [page('1', reading, widget({ alert: 'none' }, 'off'), widget({}, 'one')), page('2', widget({}, 'two'), codex)];
    assert.deepEqual(tellingWidgets({ pages }).map(w => w.id), ['one', 'c']);
    assert.deepEqual(tellingWidgets({ pages: [page('1', { ...codex, config: {} })] }), [], 'off until turned on');
  });

  it('say how much is used and when it starts again', () => {
    const alert = { service: 'opencode', ref: 'a/w', name: '30d', level: 'critical', used: 91, resetsAt: RESET, ringUntil: undefined } as const;
    assert.deepEqual(limitAlertText(alert, MS), { title: 'OpenCode · 30d limit', detail: '91% used, starts again in 1h 0m' });
    assert.equal(limitAlertText({ ...alert, used: 100, resetsAt: null }, MS).detail, 'Used up');
  });

  it('go on when what was saved is broken', async () => {
    const storage = memory();
    storage.items.set('deskdash.limitsSaid', '{"limit/claude/5h":{"level":"x"}}');
    const store = createLimitAlerts(storage);
    await store.check('a', widget(), limits(85), MS);
    assert.equal(store.alerts().size, 1);
  });
});
