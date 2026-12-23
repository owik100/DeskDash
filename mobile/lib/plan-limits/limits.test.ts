import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { demoValues, initialAudio } from '../demo/demo-data.ts';
import type { DashboardWidget, JsonValue } from '../protocol/types';
import { awaitedLimits, fullest, limitLevel, limitTexts, problemText, readPlanLimits } from './limits.ts';
import { isPlanLimitsKey, planServiceOf } from './services.ts';

const NOW = 1_800_000_000;
const five = (used: number | null, resetsAt: number | null = null) => ({ minutes: 300, used, resetsAt });
const seven = (used: number | null, resetsAt: number | null = null) => ({ minutes: 10_080, used, resetsAt });
const texts = (...windows: JsonValue[]) => limitTexts(readPlanLimits({ windows, problem: null })!, NOW * 1000);

describe('the limits of an AI plan', () => {
  it('are read as the server sends them; anything else is none', () => {
    assert.deepEqual(readPlanLimits({ windows: [five(8, NOW), seven(130)], problem: null }), { windows: [five(8, NOW), seven(100)], problem: null });
    assert.deepEqual(readPlanLimits({ windows: [{ used: '8', minutes: -1 }, 7], problem: 'later' }), {
      windows: [{ minutes: null, used: null, resetsAt: null }],
      problem: null,
    });
    assert.deepEqual(readPlanLimits({}), { windows: [], problem: null });
    for (const value of [undefined, null, 8, 'x', [1]]) assert.equal(readPlanLimits(value), null);
  });

  it('say the percentage used and the time left, the minute that has begun counted', () => {
    const [first, second] = texts(five(42, NOW + 2 * 3600 + 9 * 60 + 1), seven(25, NOW + 5 * 86_400));
    assert.deepEqual(first, { name: '5h', used: 42, percent: '42%', left: '2h 10m', spoken: '5-hour limit: 42% used, starts again in 2h 10m' });
    assert.deepEqual([second.name, second.percent, second.left], ['7d', '25%', '5d 0h']);
    assert.equal(texts(five(1, NOW + 1))[0].left, '1 min');
    assert.equal(texts(five(0))[0].spoken, '5-hour limit: 0% used');
  });

  it('are named by how long they run, also a minute more or less', () => {
    const names = [300, 299, 301, 1440, 10_080, 10_079, 43_200, 45, 60, null].map(minutes => texts({ minutes, used: 1, resetsAt: null })[0].name);
    assert.deepEqual(names, ['5h', '5h', '5h', '1d', '7d', '7d', '30d', '45m', '1h', 'limit']);
    assert.equal(texts({ minutes: 43_200, used: 3, resetsAt: NOW + 30 * 86_400 })[0].spoken, '30-day limit: 3% used, starts again in 30d 0h');
  });

  it('are not known once a limit has started again, until the next reading', () => {
    const [first, second] = texts(five(90, NOW), seven(null));
    assert.deepEqual(first, { name: '5h', used: null, percent: '—', left: undefined, spoken: '5-hour limit: not known' });
    assert.equal(second.percent, '—');
  });

  it('are only those the plan has', () => {
    assert.deepEqual(texts(seven(25)).map(limit => limit.name), ['7d'], 'a verified Ultra account');
    assert.deepEqual(texts(), []);
    const month = { minutes: 43_200, used: 26, resetsAt: null };
    assert.deepEqual(texts(five(0), seven(29), month, month).map(limit => limit.name), ['5h', '7d', '30d'], 'OpenCode Go; more than three never');
  });

  it('on a card with too little room are the most used ones, in their own order', () => {
    const of = (...used: (number | null)[]) => fullest(used.map((n, i) => ({ used: n, i })), 2).map(limit => limit.i);
    assert.deepEqual([of(5, 80, 60), of(90, 10, 40), of(7, 7, 7), of(null, 0, null), of(3)], [[1, 2], [0, 2], [0, 1], [0, 1], [0]]);
  });

  it('turn to the warning color from 50% and the critical one from 80%, or from what the widget sets', () => {
    for (const kind of ['claude', 'codex', 'opencode']) {
      const widget = (config?: DashboardWidget['config']): DashboardWidget => ({ id: 'w', kind, bind: {}, config });
      assert.deepEqual([null, 49, 50, 79, 80, 100].map(n => limitLevel(widget(), n)), [undefined, undefined, 'warning', 'warning', 'critical', 'critical']);
      assert.deepEqual([80, 90, 95].map(n => limitLevel(widget({ warningAt: 90, criticalAt: 95 }), n)), [undefined, 'warning', 'critical']);
    }
  });

  it('are empty before the first reading, in the places of the real ones', () => {
    const names = (service: 'claude' | 'codex' | 'opencode') => awaitedLimits(service).map(limit => limit.name);
    assert.deepEqual([names('claude'), names('codex'), names('opencode')], [['5h', '7d'], ['limit'], ['5h', '7d', '30d']]);
    assert.deepEqual(awaitedLimits('claude')[0], { name: '5h', used: null, percent: '…', left: undefined, spoken: 'Getting the Claude limits' });
  });

  it('say what to set up on the PC, by the service', () => {
    assert.equal(problemText('notInstalled', 'claude'), 'Needs Claude Code on the PC');
    assert.equal(problemText('noPlan', 'codex'), 'Sign in to the Codex CLI on the PC');
    assert.equal(problemText(readPlanLimits({ windows: [], problem: 'outdated' })!.problem!, 'opencode'), 'Update OpenCode on the PC');
    assert.equal(readPlanLimits({ windows: [], problem: 'noAnswer' })?.problem, 'noAnswer');
  });

  it('belong to the service their key starts with', () => {
    assert.deepEqual(['claude.limits', 'codex.30d.used', 'cpu.usage', 'codex', 'toString.x', undefined].map(planServiceOf), ['claude', 'codex', undefined, undefined, undefined, undefined]);
    assert.deepEqual(['claude.limits', 'codex.limits', 'codex.5h.used', 'cpu.limits'].map(isPlanLimitsKey), [true, true, false, false]);
  });

  it('of the demo are real ones all week', () => {
    for (let t = NOW; t < NOW + 7 * 86_400; t += 1777) {
      const values = demoValues(t, initialAudio());
      for (const service of ['claude', 'codex', 'opencode']) {
        const [first, second] = limitTexts(readPlanLimits(values[`${service}.limits`])!, t * 1000);
        // Read every five minutes: right after a reset it is known again, as the readings fall on it.
        assert.equal(first.used, values[`${service}.5h.used`]);
        assert.equal(second.used, values[`${service}.7d.used`]);
        assert.ok(first.left && second.left);
      }
      assert.equal(limitTexts(readPlanLimits(values['opencode.limits'])!, t * 1000)[2].used, values['opencode.30d.used']);
    }
  });
});
