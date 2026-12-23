import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { demoValues, initialAudio } from '../demo/demo-data.ts';
import type { DashboardWidget, JsonValue } from '../protocol/types';
import { limitLevel, limitTexts, problemText, readClaudeLimits } from './limits.ts';

const NOW = 1_800_000_000;
const limits = (fiveHour: JsonValue, sevenDay: JsonValue = null) => readClaudeLimits({ fiveHour, sevenDay, problem: null })!;

describe('the Claude limits', () => {
  it('are read as the server sends them; anything else is none', () => {
    assert.deepEqual(readClaudeLimits({ fiveHour: { used: 8, resetsAt: NOW }, sevenDay: { used: 130, resetsAt: null }, problem: null }), {
      fiveHour: { used: 8, resetsAt: NOW },
      sevenDay: { used: 100, resetsAt: null },
      problem: null,
    });
    assert.deepEqual(readClaudeLimits({ fiveHour: { used: '8' }, problem: 'later' }), { fiveHour: { used: null, resetsAt: null }, sevenDay: null, problem: null });
    for (const value of [undefined, null, 8, 'x', [1]]) assert.equal(readClaudeLimits(value), null);
  });

  it('say the percentage used and the time left, the minute that has begun counted', () => {
    const [five, seven] = limitTexts(limits({ used: 42, resetsAt: NOW + 2 * 3600 + 9 * 60 + 1 }, { used: 25, resetsAt: NOW + 5 * 86_400 }), NOW * 1000);
    assert.deepEqual(five, { name: '5h', used: 42, percent: '42%', left: '2h 10m', spoken: '5-hour limit: 42% used, starts again in 2h 10m' });
    assert.deepEqual([seven.name, seven.percent, seven.left], ['7d', '25%', '5d 0h']);
    assert.equal(limitTexts(limits({ used: 1, resetsAt: NOW + 1 }), NOW * 1000)[0].left, '1 min');
    assert.equal(limitTexts(limits({ used: 0, resetsAt: null }), NOW * 1000)[0].spoken, '5-hour limit: 0% used');
  });

  it('are not known once a limit has started again, until the next reading', () => {
    const [five, seven] = limitTexts(limits({ used: 90, resetsAt: NOW }, { used: null, resetsAt: null }), NOW * 1000);
    assert.deepEqual(five, { name: '5h', used: null, percent: '—', left: undefined, spoken: '5-hour limit: not known' });
    assert.equal(seven.percent, '—');
  });

  it('are only those the plan has', () => {
    const names = (l: ReturnType<typeof limits>) => limitTexts(l, NOW * 1000).map(limit => limit.name);
    assert.deepEqual(names(limits(null, { used: 25, resetsAt: null })), ['7d'], 'a verified Ultra account');
    assert.deepEqual(names(limits(null, null)), []);
  });

  it('turn to the warning color from 50% and the critical one from 80%, or from what the widget sets', () => {
    const widget = (config?: DashboardWidget['config']): DashboardWidget => ({ id: 'w', kind: 'claude', bind: {}, config });
    assert.deepEqual([null, 49, 50, 79, 80, 100].map(n => limitLevel(widget(), n)), [undefined, undefined, 'warning', 'warning', 'critical', 'critical']);
    assert.deepEqual([80, 90, 95].map(n => limitLevel(widget({ warningAt: 90, criticalAt: 95 }), n)), [undefined, 'warning', 'critical']);
  });

  it('say what to set up on the PC', () => {
    assert.match(problemText('notInstalled'), /Needs Claude Code/);
    assert.match(problemText('noPlan'), /Sign in/);
    assert.equal(readClaudeLimits({ fiveHour: null, sevenDay: null, problem: 'noAnswer' })?.problem, 'noAnswer');
  });

  it('of the demo are real ones all week', () => {
    for (let t = NOW; t < NOW + 7 * 86_400; t += 1777) {
      const values = demoValues(t, initialAudio());
      const [five, seven] = limitTexts(readClaudeLimits(values['claude.limits'])!, t * 1000);
      // Read every five minutes: right after a reset it is known again, as the readings fall on it.
      assert.equal(five.used, values['claude.5h.used']);
      assert.equal(seven.used, values['claude.7d.used']);
      assert.ok(five.left && seven.left);
    }
  });
});
