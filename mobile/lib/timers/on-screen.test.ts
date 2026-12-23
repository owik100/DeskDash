import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createOnScreen, saidByWidget } from './on-screen.ts';
import { togglePomodoro } from './pomodoro.ts';
import { reminderPlan, syncReminder } from './reminder.ts';
import { MINUTE, newCountdown } from './timers.ts';

describe('createOnScreen', () => {
  it('has the widgets of the open page, and none after it closed', () => {
    const onScreen = createOnScreen();
    let calls = 0;
    const stop = onScreen.subscribe(() => calls++);
    const close = onScreen.show(['a/tea', 'a/cpu']);
    assert.ok(onScreen.refs().has('a/tea') && !onScreen.refs().has('b/tea'));
    assert.equal(onScreen.refs(), onScreen.refs());
    close();
    assert.equal(onScreen.refs().size, 0);
    stop();
    onScreen.show(['a/tea']);
    assert.equal(calls, 2);
  });

  it('the page before, closing late, does not take the new one away', () => {
    const onScreen = createOnScreen();
    const close = onScreen.show(['a/tea']);
    onScreen.show(['a/water']);
    close();
    assert.deepEqual([...onScreen.refs()], ['a/water']);
  });

  it('opens the page of a widget that is there, with the newest way to do it', () => {
    const dashboard = createOnScreen();
    const opened: string[] = [];
    const close = dashboard.show(['a/tea'], key => opened.push(`old ${key}`));
    const closeNew = dashboard.show(['a/tea'], key => opened.push(key));
    close();
    dashboard.open('a/tea');
    dashboard.open('b/tea');
    closeNew();
    dashboard.open('a/tea');
    assert.deepEqual(opened, ['a/tea']);
  });
});

describe('saidByWidget', () => {
  it('is so for a timer and a pomodoro on the open page, never for a reminder', () => {
    const pomodoro = togglePomodoro(undefined, 0, { focus: MINUTE, break: MINUTE, long: MINUTE, rounds: 4, auto: false, name: 'Work', sound: true });
    const reminder = syncReminder(undefined, reminderPlan({ id: 'w', kind: 'reminder', bind: {} }), 0);
    const here = new Set(['a/w']);
    assert.deepEqual([newCountdown(MINUTE), pomodoro, reminder].map(entry => saidByWidget('a/w', entry, here)), [true, true, false]);
    assert.equal(saidByWidget('b/w', pomodoro, here), false);
  });
});
