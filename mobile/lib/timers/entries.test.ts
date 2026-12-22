import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { headText, headTimer, isTimerEntry, nextEnd, settle, type TimerEntry } from './entries.ts';
import { skipPhase, togglePomodoro, type PomodoroPlan } from './pomodoro.ts';
import { reminderPlan, syncReminder } from './reminder.ts';
import { HOUR, MINUTE, newCountdown, newStopwatch, toggleCountdown, toggleStopwatch, type Countdown } from './timers.ts';

const T = 1_800_000_000_000;
const alert = { name: 'Tea', sound: true };
const start = (length = 5 * MINUTE, now = T) => toggleCountdown(newCountdown(length), now, alert);
const plan: PomodoroPlan = { focus: 25 * MINUTE, break: 5 * MINUTE, long: 15 * MINUTE, rounds: 4, auto: false, name: 'Work', sound: true };
const pomodoro = togglePomodoro(undefined, T, plan);
const reminder = syncReminder(undefined, reminderPlan({ id: 'w', kind: 'reminder', bind: {}, config: { from: '00:00', to: '24:00', every: 1 } }), T);

describe('all timers together', () => {
  const later = start(10 * MINUTE);
  const sooner = start(2 * MINUTE);
  const watch = toggleStopwatch(newStopwatch, T);

  it('the next end is the soonest running one', () => {
    assert.equal(nextEnd([later, watch, sooner, newCountdown(1), pomodoro]), T + 2 * MINUTE);
    assert.equal(nextEnd([watch]), undefined);
    assert.equal(nextEnd([watch, pomodoro]), T + 25 * MINUTE);
    assert.equal(nextEnd([later, reminder]), reminder.status === 'waiting' && reminder.nextAt);
    assert.equal(headTimer(new Map([['a/water', reminder]]), 'a'), undefined, 'a reminder is not in the top bar');
  });

  it('the top bar shows the timer that ends first, else a running stopwatch, of this dashboard only', () => {
    const all = new Map<string, TimerEntry>([['a/watch', watch], ['a/late', later], ['a/soon', sooner], ['ab/other', start(1)]]);
    assert.equal(headTimer(all, 'a')?.widgetId, 'soon');
    assert.equal(headTimer(new Map([['a/watch', watch]]), 'a')?.widgetId, 'watch');
    assert.equal(headTimer(new Map([['a/watch', newStopwatch]]), 'a'), undefined);
    assert.equal(headTimer(all, 'b'), undefined);
    assert.equal(headTimer(new Map<string, TimerEntry>([['a/watch', watch], ['a/work', pomodoro]]), 'a')?.widgetId, 'work');
  });

  it('the top bar shows the time of each kind', () => {
    assert.equal(headText(watch, T + 90_000), '1:30');
    assert.equal(headText(sooner, T + 90_000), '0:30');
    assert.equal(headText(pomodoro, T + MINUTE), '24:00');
  });

  it('settling gives the same object when nothing ended', () => {
    for (const e of [watch, later, pomodoro]) assert.equal(settle(e, T + MINUTE), e);
  });
});

describe('isTimerEntry', () => {
  it('takes every state there is, also from JSON, and nothing else', () => {
    const paused = toggleCountdown(start(), T, alert);
    for (const e of [newStopwatch, toggleStopwatch(newStopwatch, T), newCountdown(1), start(), paused, settle(start(), T + HOUR), pomodoro, togglePomodoro(pomodoro, T, plan), settle(pomodoro, T + HOUR), skipPhase(pomodoro, T), reminder]) {
      assert.ok(isTimerEntry(JSON.parse(JSON.stringify(e))), JSON.stringify(e));
    }
    const { endsAt: _endsAt, ...broken } = start() as Countdown & { status: 'running' };
    for (const e of [null, 1, {}, { kind: 'alarm' }, { kind: 'stopwatch' }, broken, { ...newStopwatch, laps: ['x'] }, { ...pomodoro, plan: { ...plan, focus: 0 } }, { ...pomodoro, phase: 'nap' }]) {
      assert.ok(!isTimerEntry(e), JSON.stringify(e));
    }
  });
});
