import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dayOf,
  dismissReminder,
  doneReminder,
  doneToday,
  isReminder,
  laterReminder,
  leaveReminder,
  nextReminder,
  quietReminder,
  reminderLook,
  reminderMessage,
  reminderNext,
  reminderPlan,
  resetReminder,
  returnReminder,
  savedReminder,
  settleReminder,
  syncReminder,
  toggleReminder,
  type Reminder,
  type ReminderPlan,
} from './reminder.ts';
import { HOUR, MINUTE } from './timers.ts';

const plan: ReminderPlan = { name: 'Drink water', picture: 'glass', every: HOUR, from: 9, to: 17, days: 'all', goal: 3, takes: 0, sound: true };
/** Local time: 21 December 2026 is a Monday. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const fresh = (now = at(21, 9), p = plan) => syncReminder(undefined, p, now);
const nextAt = (r: Reminder) => (r.status === 'waiting' ? r.nextAt : undefined);

describe('when the next one comes', () => {
  it('counts from the answer, within the hours', () => {
    assert.equal(nextReminder(plan, at(21, 10, 20)), at(21, 11, 20));
    assert.equal(nextReminder(plan, at(21, 16)), at(21, 17));
    assert.equal(nextReminder(plan, at(21, 16, 30)), at(22, 10));
    assert.equal(nextReminder(plan, at(21, 7)), at(21, 10));
    assert.equal(nextReminder(plan, at(21, 20)), at(22, 10));
  });

  it('keeps to its days', () => {
    assert.equal(nextReminder({ ...plan, days: 'weekdays' }, at(25, 16, 30)), at(28, 10));
    assert.equal(nextReminder({ ...plan, days: 'weekend' }, at(21, 12)), at(26, 10));
  });

  it('comes at the end of hours shorter than the wait', () => {
    assert.equal(nextReminder({ ...plan, from: 9, to: 10, every: 3 * HOUR }, at(21, 12)), at(22, 10));
  });

  it('goes past midnight, and all day long', () => {
    const night = { ...plan, from: 22, to: 6 };
    assert.equal(nextReminder(night, at(21, 23, 30)), at(22, 0, 30));
    assert.equal(nextReminder(night, at(22, 5, 30)), at(22, 23));
    assert.equal(nextReminder({ ...plan, from: 0, to: 24 }, at(21, 12)), at(21, 13));
  });
});

describe('a reminder', () => {
  it('comes, and waits for an answer without piling up', () => {
    const due = settleReminder(fresh(), at(21, 10));
    assert.equal(due.status, 'due');
    assert.equal(settleReminder(due, at(21, 15)), due);
    assert.deepEqual(reminderMessage(due, at(21, 10)), { title: 'Drink water', detail: '0 of 3 today', ringUntil: at(21, 10) + 4000, step: 'due' });
    assert.equal(nextAt(doneReminder(due, at(21, 15))), at(21, 16));
  });

  it('is gone when its hours are over, and shows a while when it came at their end', () => {
    const due = settleReminder(fresh(), at(21, 10));
    assert.equal(reminderNext(due), at(21, 17));
    assert.equal(nextAt(settleReminder(due, at(21, 17))), at(22, 10));
    const last = settleReminder(fresh(at(21, 16)), at(21, 17));
    assert.equal(last.status, 'due');
    assert.equal(reminderNext(last), at(21, 17, 30));
  });

  it('looked at late shows within its hours, never at night or on another day', () => {
    assert.equal(settleReminder(fresh(), at(21, 14)).status, 'due');
    assert.equal(nextAt(settleReminder(fresh(), at(21, 22))), at(22, 10));
    assert.equal(nextAt(settleReminder(fresh(), at(23, 11))), at(23, 12));
  });

  it('comes again ten minutes after Later', () => {
    const due = settleReminder(fresh(), at(21, 10));
    const later = laterReminder(due, at(21, 10, 5));
    assert.equal(nextAt(later), at(21, 10, 15));
    assert.equal(doneToday(later, at(21, 10, 5)), 0);
  });

  it('can be done before it comes, and is quiet from the goal to the next day', () => {
    let r = fresh();
    r = doneReminder(r, at(21, 9, 30));
    assert.equal(nextAt(r), at(21, 10, 30));
    r = doneReminder(doneReminder(r, at(21, 11)), at(21, 12));
    assert.equal(doneToday(r, at(21, 12)), 3);
    assert.equal(nextAt(r), at(22, 10));
    assert.equal(reminderLook(plan, r, at(21, 12)).text, 'Done · 3/3');
    assert.equal(doneToday(r, at(22, 0, 1)), 0);
    // Before the hours begin: this day is done too.
    const early = { ...plan, goal: 1 };
    assert.equal(nextAt(doneReminder(fresh(at(21, 7), early), at(21, 8))), at(22, 10));
  });

  it('stops and goes on, keeping the count', () => {
    const paused = toggleReminder(doneReminder(fresh(), at(21, 9, 30)), at(21, 9, 40));
    assert.equal(reminderNext(paused), undefined);
    assert.equal(settleReminder(paused, at(21, 15)), paused);
    assert.equal(doneReminder(paused, at(21, 10)).status, 'paused');
    const on = toggleReminder(paused, at(21, 14));
    assert.deepEqual([nextAt(on), doneToday(on, at(21, 14))], [at(21, 15), 1]);
  });
});

describe('resetReminder', () => {
  it('starts the day again, also after the goal and from one that waits for an answer', () => {
    const full = [1, 2, 3].reduce(r => doneReminder(r, at(21, 11)), fresh());
    const again = resetReminder(full, at(21, 12));
    assert.deepEqual([nextAt(again), doneToday(again, at(21, 12))], [at(21, 13), 0]);
    assert.equal(nextAt(resetReminder(settleReminder(fresh(), at(21, 10)), at(21, 10))), at(21, 11));
  });

  it('leaves a paused one paused', () => {
    const paused = resetReminder(toggleReminder(doneReminder(fresh(), at(21, 9)), at(21, 9)), at(21, 10));
    assert.deepEqual([paused.status, paused.count], ['paused', 0]);
  });
});

describe('one that takes a while', () => {
  const stretch: ReminderPlan = { ...plan, name: 'Stretch', goal: 0, takes: 20_000 };
  const start = at(21, 10);
  const running = settleReminder(fresh(at(21, 9), stretch), start);

  it('counts down as soon as it comes and is done at the end, with a message that goes by itself', () => {
    assert.equal(reminderNext(running), start + 20_000);
    assert.equal(settleReminder(running, start + 19_000), running);
    assert.deepEqual(reminderMessage(running, start), { title: 'Stretch', detail: '', ringUntil: start + 4000, step: 'running' });
    assert.equal(reminderLook(stretch, running, start + 6000).text, '0:14');

    const end = start + 20_000;
    const finished = settleReminder(running, end + 20);
    assert.deepEqual([doneToday(finished, end), nextAt(finished)], [1, end + HOUR]);
    assert.deepEqual(reminderMessage(finished, end), { title: 'Stretch', detail: 'Done · 1 today', ringUntil: end + 4000, step: 'finished' });
    assert.equal(reminderNext(finished), end + 6000);
    assert.equal(reminderMessage(settleReminder(finished, end + 6000), end + 6000), undefined);
    assert.equal(reminderMessage(dismissReminder(finished), end), undefined);
    assert.equal(nextAt(dismissReminder(finished)), end + HOUR);
  });

  it('can be done before the end, put off or paused', () => {
    assert.equal(doneToday(doneReminder(running, start + 5000), start), 1);
    const later = laterReminder(running, start);
    assert.deepEqual([nextAt(later), doneToday(later, start)], [at(21, 10, 10), 0]);
    assert.equal(settleReminder(later, at(21, 10, 10)).status, 'running');
    assert.equal(toggleReminder(running, start).status, 'paused');
  });

  it('counts from when it shows, and not at all after its hours', () => {
    const waiting = fresh(at(21, 9), stretch);
    assert.equal(reminderNext(settleReminder(waiting, at(21, 14))), at(21, 14) + 20_000);
    const night = settleReminder(waiting, at(21, 22));
    assert.deepEqual([nextAt(night), doneToday(night, at(21, 22))], [at(22, 10), 0]);
  });

  it('that ended a while ago counts, without a late message', () => {
    const later = settleReminder(running, at(21, 10, 30));
    assert.equal(doneToday(later, at(21, 10, 30)), 1);
    assert.equal(reminderMessage(later, at(21, 10, 30)), undefined);
  });

  it('keeps running through a change in the editor, and one already waiting for an answer starts with it', () => {
    assert.equal(syncReminder(running, { ...stretch, takes: 5000 }, start).status, 'running');
    const due = syncReminder(settleReminder(fresh(), start), stretch, start + 1000);
    assert.deepEqual([due.status, reminderNext(due)], ['due', start]);
    assert.equal(settleReminder(due, start + 1000).status, 'running');
  });

  it('is read back from the storage in every step', () => {
    for (const r of [running, settleReminder(running, start + 20_000)]) assert.ok(isReminder(JSON.parse(JSON.stringify(r))));
  });
});

describe('with the app off the screen', () => {
  const away = (r: Reminder, from: number, to: number) => returnReminder(leaveReminder(r, from), to);

  it('its time stands, and goes on where it was', () => {
    const left = leaveReminder(fresh(), at(21, 9, 40));
    assert.equal(reminderNext(left), undefined);
    assert.equal(settleReminder(left, at(21, 12)), left);
    assert.equal(leaveReminder(left, at(21, 11)), left, 'only the first moment counts');
    const back = returnReminder(left, at(21, 12));
    assert.deepEqual([nextAt(back), back.awayAt], [at(21, 12, 20), undefined]);
    assert.equal(returnReminder(back, at(21, 13)), back);
    // Often away for a moment: it comes all the same.
    let r = fresh();
    for (let m = 5; m < 60; m += 5) r = away(r, at(21, 9, m), at(21, 9, m) + 1000);
    assert.equal(nextAt(r), at(21, 10) + 11_000);
    assert.equal(nextAt(away(laterReminder(settleReminder(fresh(), at(21, 10)), at(21, 10)), at(21, 10, 4), at(21, 11))), at(21, 11, 6));
  });

  it('it starts the next day anew, and an evening over the hours is not made up for', () => {
    assert.equal(nextAt(away(fresh(), at(21, 9, 40), at(22, 11))), at(22, 12));
    assert.equal(nextAt(away(fresh(), at(21, 9, 40), at(22, 8))), at(22, 10));
    assert.equal(nextAt(away(fresh(), at(21, 9, 40), at(21, 16, 50))), at(22, 10));
    const night = fresh(at(21, 23, 30), { ...plan, from: 22, to: 6 });
    assert.equal(nextAt(away(night, at(21, 23, 50), at(22, 0, 50))), at(22, 1, 30), 'the same hours past midnight');
  });

  it('it counts nothing before it was seen in the hours of the day', () => {
    assert.equal(nextAt(away(fresh(at(21, 7)), at(21, 7, 5), at(21, 9, 45))), at(21, 10, 45));
    assert.equal(nextAt(away(fresh(at(21, 7)), at(21, 7, 5), at(21, 8))), at(21, 10));
  });

  it('one a day, at the end of short hours, keeps its time', () => {
    const daily = fresh(at(21, 9), { ...plan, from: 12, to: 13, every: 2 * HOUR });
    assert.equal(nextAt(away(daily, at(21, 12, 10), at(21, 12, 20))), at(21, 13));
    assert.equal(nextAt(away(daily, at(21, 10), at(21, 12, 20))), at(21, 13));
    assert.equal(nextAt(away(daily, at(21, 12, 10), at(21, 15))), at(22, 13));
  });

  it('it stays quiet for the day once the goal is reached', () => {
    const done = [1, 2, 3].reduce(r => doneReminder(r, at(21, 11)), fresh());
    assert.equal(nextAt(away(done, at(21, 11, 30), at(21, 13))), at(22, 10));
    assert.equal(nextAt(away(done, at(21, 11, 30), at(22, 12))), at(22, 13));
  });

  it('one not answered waits, until its hours are over', () => {
    const due = settleReminder(fresh(), at(21, 10));
    const back = away(due, at(21, 10, 1), at(21, 15));
    assert.deepEqual(back, due);
    assert.equal(nextAt(away(due, at(21, 10, 1), at(22, 9, 30))), at(22, 10, 30));
  });

  it('a countdown stands too, and is not done with nobody there', () => {
    const running = settleReminder(fresh(at(21, 9), { ...plan, takes: 20_000 }), at(21, 10));
    const back = away(running, at(21, 10) + 5000, at(21, 11));
    assert.deepEqual([back.status, reminderNext(back), back.count], ['running', at(21, 11) + 15_000, 0]);
    assert.deepEqual([nextAt(away(running, at(21, 10) + 5000, at(22, 9))), running.count], [at(22, 10), 0]);
  });

  it('a paused one, and one of another dashboard, are left as they are', () => {
    const paused = toggleReminder(fresh(), at(21, 9, 5));
    assert.equal(leaveReminder(paused, at(21, 9, 10)), paused);
    assert.equal(leaveReminder(quietReminder(fresh()), at(21, 9, 10)).awayAt, undefined);
    assert.deepEqual(returnReminder(quietReminder(leaveReminder(fresh(), at(21, 9, 10))), at(21, 11)), quietReminder(fresh()));
  });

  it('a change in the editor is taken in, and it goes on standing', () => {
    const left = leaveReminder(fresh(), at(21, 9, 30));
    assert.equal(syncReminder(left, { ...plan }, at(21, 11)), left);
    const changed = syncReminder(left, { ...plan, every: 2 * HOUR }, at(21, 11));
    assert.equal(reminderNext(changed), undefined);
    assert.equal(nextAt(returnReminder(changed, at(21, 12))), at(21, 13, 30));
  });

  it('is read back standing, from the last moment known when the app was stopped at once', () => {
    const left = JSON.parse(JSON.stringify(leaveReminder(fresh(), at(21, 9, 40))));
    assert.ok(isReminder(left) && !isReminder({ ...left, awayAt: 'x' }));
    assert.deepEqual(savedReminder(left), left);
    assert.equal(nextAt(returnReminder(savedReminder(fresh()), at(21, 13))), at(21, 14));
    const due = settleReminder(fresh(), at(21, 10));
    assert.deepEqual(returnReminder(savedReminder(due), at(21, 13)), due);
  });
});

describe('syncReminder', () => {
  it('gives the same object while nothing changed', () => {
    const r = fresh();
    assert.equal(syncReminder(r, { ...plan }, at(21, 9, 30)), r);
  });

  it('takes new options at once, never as an overdue one', () => {
    const r = fresh();
    assert.equal(nextAt(syncReminder(r, { ...plan, every: 2 * HOUR }, at(21, 9, 30))), at(21, 11));
    assert.equal(nextAt(syncReminder(r, { ...plan, every: 15 * MINUTE }, at(21, 9, 30))), at(21, 9, 45));
    const renamed = syncReminder(r, { ...plan, name: 'Tea' }, at(21, 9, 30));
    assert.deepEqual([renamed.plan.name, nextAt(renamed)], ['Tea', at(21, 10)]);
    const done = doneReminder(r, at(21, 9, 30));
    assert.equal(nextAt(syncReminder(done, { ...plan, goal: 1 }, at(21, 9, 40))), at(22, 10));
  });

  it('is quiet on another dashboard and starts again when back, with the count of the day', () => {
    const away = quietReminder(doneReminder(fresh(), at(21, 9, 30)));
    assert.equal(quietReminder(away), away);
    assert.equal(reminderNext(away), undefined);
    assert.equal(settleReminder(away, at(21, 12)), away);
    const back = syncReminder(away, plan, at(21, 13));
    assert.deepEqual([nextAt(back), doneToday(back, at(21, 13))], [at(21, 14), 1]);
    assert.equal(reminderMessage(quietReminder(settleReminder(fresh(), at(21, 10))), at(21, 10)), undefined);
  });
});

describe('what it shows', () => {
  it('says when the next one comes', () => {
    const text = (r: Reminder, now: number) => reminderLook(plan, r, now).text;
    assert.equal(text(fresh(), at(21, 9, 36)), '24 min · 0/3');
    assert.equal(text(settleReminder(fresh(), at(21, 10)), at(21, 10)), 'Now · 0/3');
    assert.equal(text(toggleReminder(fresh(), at(21, 9)), at(21, 9)), 'Paused · 0/3');
    assert.equal(text(fresh(at(21, 18)), at(21, 18)), 'Tomorrow · 0/3');
    const friday = fresh(at(25, 18), { ...plan, days: 'weekdays', goal: 0 });
    assert.equal(reminderLook(friday.plan, friday, at(25, 18)).text, 'Monday');
    assert.equal(reminderLook(friday.plan, doneReminder(friday, at(25, 18)), at(25, 18)).text, 'Monday · 1×');
  });

  it('rests out of its hours and while paused, and fills the glass towards the goal', () => {
    assert.equal(reminderLook(plan, fresh(), at(21, 9, 5)).resting, false);
    assert.equal(reminderLook(plan, fresh(at(21, 20)), at(21, 20)).resting, true);
    assert.equal(reminderLook(plan, toggleReminder(fresh(), at(21, 9)), at(21, 9)).resting, true);
    assert.equal(reminderLook(plan, doneReminder(fresh(), at(21, 9)), at(21, 9)).part, 1 / 3);
    assert.equal(reminderLook({ ...plan, goal: 0 }, fresh(), at(21, 9)).part, undefined);
    assert.deepEqual(reminderLook(plan, undefined, at(21, 20)), { text: '1 h · 0/3', resting: false, part: 0 });
  });

  it('writes the day of the device', () => assert.equal(dayOf(at(5, 23, 59)), '2026-12-05'));
});

describe('reminderPlan', () => {
  it('reads the options, and their defaults', () => {
    assert.deepEqual(reminderPlan({ id: 'w', kind: 'reminder', bind: {} }), {
      name: 'Reminder', picture: 'bell', every: HOUR, from: 9, to: 17, days: 'all', goal: 0, takes: 0, sound: true,
    });
    const own = reminderPlan({
      id: 'w', kind: 'reminder', bind: {},
      config: { text: ' Eyes ', picture: 'eyes', every: 0.25, from: '08:00', to: '24:00', days: 'weekdays', goal: 5, takes: 20, ring: false },
    });
    assert.deepEqual(own, { name: 'Eyes', picture: 'eyes', every: 15_000, from: 8, to: 24, days: 'weekdays', goal: 5, takes: 20_000, sound: false });
    assert.equal(reminderPlan({ id: 'w', kind: 'reminder', bind: {}, config: { picture: 'eyes', art: false } }).picture, '');
  });
});

describe('isReminder', () => {
  it('takes every state from JSON and nothing broken', () => {
    const due = settleReminder(fresh(), at(21, 10));
    for (const r of [fresh(), due, toggleReminder(due, at(21, 10)), quietReminder(due)]) {
      assert.ok(isReminder(JSON.parse(JSON.stringify(r))), JSON.stringify(r));
    }
    for (const bad of [{ ...fresh(), plan: null }, { ...fresh(), plan: { ...plan, every: 0 } }, { ...fresh(), nextAt: 'x' }, { ...due, status: 'gone' }, { ...fresh(), plan: { ...plan, days: 'never' } }]) {
      assert.ok(!isReminder(bad as Record<string, unknown>), JSON.stringify(bad));
    }
  });
});
