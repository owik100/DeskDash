import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { TimerEntry } from './entries.ts';
import { createNoticeSync, noticesOf, type Notice } from './notices.ts';
import { skipPhase, togglePomodoro, type PomodoroPlan } from './pomodoro.ts';
import { reminderPlan, syncReminder } from './reminder.ts';
import { MINUTE, addMinute, newCountdown, newStopwatch, toggleCountdown, toggleStopwatch } from './timers.ts';

const T = 1_800_000_000_000;
const alert = { name: 'Tea', sound: true };
const plan: PomodoroPlan = { focus: 25 * MINUTE, break: 5 * MINUTE, long: 15 * MINUTE, rounds: 2, auto: false, name: 'Work', sound: true };
const of = (entry: TimerEntry, now = T) => noticesOf(new Map([['a/w', entry]]), now);

describe('noticesOf', () => {
  it('has the end of a running timer, with the minutes added on the way', () => {
    const running = toggleCountdown(newCountdown(5 * MINUTE), T, alert);
    assert.deepEqual(of(running), [{ id: 'a/w#0', at: T + 5 * MINUTE, title: 'Tea', body: "Time's up · 5 min", channel: 'timer', punctual: true }]);
    assert.equal(of(addMinute(running, T))[0].at, T + 6 * MINUTE);
    assert.equal(of(toggleCountdown(newCountdown(MINUTE), T, { ...alert, sound: false }))[0].channel, 'silent');
  });

  it('has nothing for what does not run, and nothing past', () => {
    const running = toggleCountdown(newCountdown(5 * MINUTE), T, alert);
    for (const entry of [newCountdown(MINUTE), toggleCountdown(running, T, alert), toggleStopwatch(newStopwatch, T)]) assert.deepEqual(of(entry), []);
    assert.deepEqual(of(running, T + 5 * MINUTE), []);
  });

  it('has the end of the phase of a pomodoro, and of the whole set when it goes on by itself', () => {
    assert.deepEqual(of(togglePomodoro(undefined, T, plan)).map(n => [n.at - T, n.title, n.body]), [[25 * MINUTE, 'Focus is done', 'Next: Break, 5 min']]);
    const auto = of(togglePomodoro(undefined, T, { ...plan, auto: true }));
    assert.deepEqual(auto.map(n => [(n.at - T) / MINUTE, n.title, n.body]), [
      [25, 'Focus is done', 'Now: Break, 5 min'],
      [30, 'The break is over', 'Now: Focus, 25 min'],
      [55, 'Focus is done', 'Now: Long break, 15 min'],
      [70, 'All rounds done', 'Work'],
    ]);
    assert.equal(new Set(auto.map(n => n.id)).size, 4);
    assert.equal(of(skipPhase(togglePomodoro(undefined, T, plan), T)!)[0].title, 'The break is over');
  });

  it('has the reminders, not to the second', () => {
    const reminder = syncReminder(undefined, reminderPlan({ id: 'w', kind: 'reminder', bind: {}, config: { from: '00:00', to: '24:00', every: 1, ring: false } }), T);
    const notices = of(reminder);
    assert.equal(notices.length, 3);
    assert.deepEqual([notices[0].channel, notices[0].punctual], ['silent', false]);
  });
});

describe('createNoticeSync', () => {
  const notice = (id: string, at = T): Notice => ({ id, at, title: id, body: '', channel: 'timer', punctual: true });

  function device(before: [string, string][] = []) {
    const waiting = new Map(before);
    const calls: string[] = [];
    let fail = false;
    return {
      waiting,
      calls,
      failNext: () => (fail = true),
      scheduled: async () => [...waiting],
      async schedule(n: Notice, mark: string) {
        await Promise.resolve();
        if (fail) {
          fail = false;
          throw new Error('no');
        }
        calls.push(`+${n.id}`);
        waiting.set(n.id, mark);
      },
      async cancel(id: string) {
        calls.push(`-${id}`);
        waiting.delete(id);
      },
    };
  }

  it('changes only what differs, also from before the app was closed', async () => {
    const d = device([['old', 'x']]);
    const sync = createNoticeSync(d);
    await sync.sync([notice('a'), notice('b')], true);
    assert.deepEqual(d.calls, ['-old', '+a', '+b']);
    await sync.sync([notice('a'), notice('b', T + 1)], true);
    assert.deepEqual(d.calls.slice(3), ['+b']);

    const again = device([...d.waiting]);
    await createNoticeSync(again).sync([notice('a'), notice('b', T + 1)], true);
    assert.deepEqual(again.calls, []);
  });

  it('gives all again when the device begins to let it be on time', async () => {
    const d = device();
    const sync = createNoticeSync(d);
    await sync.sync([notice('a')], false);
    await sync.sync([notice('a')], true);
    assert.deepEqual(d.calls, ['+a', '+a']);
  });

  it('ends with the last wish, whenever it came', async () => {
    const d = device();
    const sync = createNoticeSync(d);
    const first = sync.sync([notice('a'), notice('b')], true);
    void sync.sync([notice('c')], true);
    await Promise.resolve();
    await Promise.all([first, sync.sync([notice('d')], true)]);
    assert.deepEqual([...d.waiting.keys()], ['d']);
  });

  it('goes on after an error', async t => {
    t.mock.method(console, 'warn', () => {});
    const d = device();
    const sync = createNoticeSync(d);
    d.failNext();
    await sync.sync([notice('a')], true);
    assert.deepEqual([...d.waiting.keys()], []);
    await sync.sync([notice('a')], true);
    assert.deepEqual([...d.waiting.keys()], ['a']);
  });
});
