import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  HOUR,
  MAX_LAPS,
  MAX_LENGTH,
  MINUTE,
  MIN_LENGTH,
  RING_MS,
  SECOND,
  addMinute,
  countdownText,
  endedText,
  headTimer,
  isTimerEntry,
  lapStopwatch,
  lastLaps,
  lengthText,
  newCountdown,
  newStopwatch,
  nextEnd,
  nextReady,
  partLeft,
  resetCountdown,
  ringLeft,
  setLength,
  settle,
  shortLength,
  stepLength,
  stopwatchText,
  stopwatchTime,
  timeLeft,
  toggleCountdown,
  toggleStopwatch,
  type Countdown,
  type TimerEntry,
} from './timers.ts';

const T = 1_800_000_000_000;
const alert = { name: 'Tea', sound: true };
const start = (length = 5 * MINUTE, now = T) => toggleCountdown(newCountdown(length), now, alert);

describe('the stopwatch', () => {
  it('counts from its start, leaving out the pauses', () => {
    let watch = toggleStopwatch(newStopwatch, T);
    assert.equal(stopwatchTime(watch, T + 90 * SECOND), 90 * SECOND);
    watch = toggleStopwatch(watch, T + 90 * SECOND);
    assert.equal(stopwatchTime(watch, T + HOUR), 90 * SECOND, 'paused');
    watch = toggleStopwatch(watch, T + HOUR);
    assert.equal(stopwatchTime(watch, T + HOUR + 5 * SECOND), 95 * SECOND);
  });

  it('never goes under what it had when the clock of the device is set back', () => {
    const watch = { ...toggleStopwatch(newStopwatch, T), elapsed: 5000 };
    assert.equal(stopwatchTime(watch, T - HOUR), 5000);
  });

  it('keeps laps, each with its own length, the newest first', () => {
    let watch = toggleStopwatch(newStopwatch, T);
    for (const s of [10, 25, 60]) watch = lapStopwatch(watch, T + s * SECOND);
    assert.deepEqual(lastLaps(watch, 2), [
      { number: 3, time: 35 * SECOND },
      { number: 2, time: 15 * SECOND },
    ]);
    assert.equal(lastLaps(watch, 10).length, 3);
    assert.deepEqual(lastLaps(watch, 0), []);
    const paused = toggleStopwatch(watch, T + 70 * SECOND);
    assert.equal(lapStopwatch(paused, T + 80 * SECOND), paused, 'no lap while paused');
    const full = { ...watch, laps: Array.from({ length: MAX_LAPS }, (_, i) => i) };
    assert.equal(lapStopwatch(full, T + HOUR), full);
  });

  it('writes tenths up to an hour', () => {
    assert.equal(stopwatchText(0, true), '0:00.0');
    assert.equal(stopwatchText(65_480, true), '1:05.4');
    assert.equal(stopwatchText(65_480, false), '1:05');
    assert.equal(stopwatchText(HOUR - 1, true), '59:59.9');
    assert.equal(stopwatchText(HOUR + 2 * MINUTE + 5400, true), '1:02:05');
  });
});

describe('the timer', () => {
  it('counts to its end, and a pause moves the end', () => {
    let timer = start();
    assert.equal(timeLeft(timer, T + 2 * MINUTE), 3 * MINUTE);
    timer = toggleCountdown(timer, T + 2 * MINUTE, alert);
    assert.equal(timer.status, 'paused');
    assert.equal(timeLeft(timer, T + HOUR), 3 * MINUTE);
    timer = toggleCountdown(timer, T + HOUR, alert);
    assert.equal(timer.status === 'running' && timer.endsAt, T + HOUR + 3 * MINUTE);
    assert.equal(partLeft(timer, T + HOUR), 0.6);
  });

  it('shows its whole length at the start, also when the screen has an older moment', () => {
    assert.equal(timeLeft(start(), T - 4 * SECOND), 5 * MINUTE);
  });

  it('is finished once its end has passed, however late that is noticed', () => {
    const timer = start();
    assert.equal(settle(timer, T + 5 * MINUTE - 1), timer);
    const done = settle(timer, T + 3 * HOUR) as Countdown;
    assert.equal(done.status === 'done' && done.endedAt, T + 5 * MINUTE);
    assert.equal(timeLeft(done, T + 3 * HOUR), 0);
    assert.equal(partLeft(done, T), 0);
  });

  it('rings for 30 seconds from its end, and not when it ended long ago or without sound', () => {
    const done = settle(start(), T + 5 * MINUTE) as Countdown;
    assert.equal(ringLeft(done, T + 5 * MINUTE), RING_MS);
    assert.equal(ringLeft(done, T + 5 * MINUTE + 29 * SECOND), SECOND);
    assert.ok(ringLeft(done, T + 5 * MINUTE + 30 * SECOND) <= 0);
    assert.ok(ringLeft(done, T + 7 * MINUTE) <= 0);
    assert.equal(ringLeft({ ...done, sound: false } as Countdown, T + 5 * MINUTE), 0);
    assert.equal(ringLeft(start(), T), 0);
  });

  it('goes back to its length after a reset and after the end', () => {
    const idle = { kind: 'timer', status: 'idle', length: 5 * MINUTE, base: 5 * MINUTE };
    assert.deepEqual(resetCountdown(start()), idle);
    assert.deepEqual(toggleCountdown(settle(start(), T + HOUR) as Countdown, T + HOUR, alert), idle);
  });

  it('gets a minute more while it runs, is paused or is over', () => {
    const running = addMinute(start(), T + MINUTE);
    assert.equal(timeLeft(running, T + MINUTE), 5 * MINUTE);
    const longer = addMinute(start(), T);
    assert.equal(partLeft(longer, T), 1, 'the added minute counts into the whole');
    assert.equal(resetCountdown(longer).length, 5 * MINUTE, 'not into the length it goes back to');
    const paused = addMinute(toggleCountdown(start(), T, alert), T + HOUR);
    assert.deepEqual([paused.status, timeLeft(paused, 0)], ['paused', 6 * MINUTE]);
    const again = addMinute(settle(start(), T + HOUR) as Countdown, T + HOUR);
    assert.deepEqual([again.status, timeLeft(again, T + HOUR)], ['running', MINUTE]);
    const idle = newCountdown(MINUTE);
    assert.equal(addMinute(idle, T), idle);
  });

  it('changes its length only before the start, within limits', () => {
    assert.equal(setLength(newCountdown(MINUTE), 7 * MINUTE, MINUTE).length, 7 * MINUTE);
    assert.equal(setLength(newCountdown(MINUTE), 1, MINUTE).length, MIN_LENGTH);
    assert.equal(setLength(newCountdown(MINUTE), 99 * HOUR, MINUTE).length, MAX_LENGTH);
    const running = start();
    assert.equal(setLength(running, MINUTE, MINUTE), running);
  });

  it('takes the ready times in turn, from the first after one of its own', () => {
    const ready = [5, 10, 15].map(m => m * MINUTE);
    assert.equal(nextReady(ready, 5 * MINUTE), 10 * MINUTE);
    assert.equal(nextReady(ready, 15 * MINUTE), 5 * MINUTE);
    assert.equal(nextReady(ready, 7 * MINUTE), 5 * MINUTE);
    assert.equal(nextReady([], MINUTE), MINUTE);
  });

  it('steps by 10 s, 1 min and 5 min, on round numbers, and back the same way', () => {
    const up = (length: number) => stepLength(length, 1);
    const down = (length: number) => stepLength(length, -1);
    assert.equal(up(50 * SECOND), MINUTE);
    assert.equal(up(MINUTE), 2 * MINUTE);
    assert.equal(up(2.5 * MINUTE), 3 * MINUTE);
    assert.equal(up(HOUR), 65 * MINUTE);
    assert.equal(down(65 * MINUTE), HOUR);
    assert.equal(down(HOUR), 59 * MINUTE);
    assert.equal(down(2 * MINUTE), MINUTE);
    assert.equal(down(MINUTE), 50 * SECOND);
    assert.equal(down(MIN_LENGTH), MIN_LENGTH);
    assert.equal(up(MAX_LENGTH), MAX_LENGTH);
    for (const length of [30 * SECOND, MINUTE, 7 * MINUTE, HOUR, 2 * HOUR]) assert.equal(down(up(length)), length);
  });

  it('writes what is left rounded up, so 0:00 is the end', () => {
    assert.equal(countdownText(5 * MINUTE), '5:00');
    assert.equal(countdownText(5 * MINUTE - 1), '5:00');
    assert.equal(countdownText(1), '0:01');
    assert.equal(countdownText(0), '0:00');
    assert.equal(countdownText(HOUR + 30 * MINUTE), '1:30:00');
  });
});

describe('texts', () => {
  it('name lengths and how long ago it ended', () => {
    assert.deepEqual([5 * MINUTE, 90 * MINUTE, 30 * SECOND, 90 * SECOND, HOUR].map(lengthText), ['5 min', '1 h 30 min', '30 s', '1 min 30 s', '1 h']);
    assert.deepEqual([5 * MINUTE, 90 * MINUTE, 30 * SECOND, 90 * SECOND, 2 * HOUR].map(shortLength), ['5m', '90m', '30s', '1:30', '2h']);
    assert.equal(endedText(T, T + 59 * SECOND), "Time's up");
    assert.equal(endedText(T, T - SECOND), "Time's up");
    assert.equal(endedText(T, T + 12.5 * MINUTE), 'Ended 12 min ago');
  });
});

describe('all timers together', () => {
  const later = start(10 * MINUTE);
  const sooner = start(2 * MINUTE);
  const watch = toggleStopwatch(newStopwatch, T);

  it('the next end is the soonest running one', () => {
    assert.equal(nextEnd([later, watch, sooner, newCountdown(1)]), T + 2 * MINUTE);
    assert.equal(nextEnd([watch]), undefined);
  });

  it('the top bar shows the timer that ends first, else a running stopwatch, of this dashboard only', () => {
    const all = new Map<string, TimerEntry>([['a/watch', watch], ['a/late', later], ['a/soon', sooner], ['ab/other', start(1)]]);
    assert.equal(headTimer(all, 'a')?.widgetId, 'soon');
    assert.equal(headTimer(new Map([['a/watch', watch]]), 'a')?.widgetId, 'watch');
    assert.equal(headTimer(new Map([['a/watch', newStopwatch]]), 'a'), undefined);
    assert.equal(headTimer(all, 'b'), undefined);
  });
});

describe('isTimerEntry', () => {
  it('takes every state there is, also from JSON, and nothing else', () => {
    const paused = toggleCountdown(start(), T, alert);
    for (const e of [newStopwatch, toggleStopwatch(newStopwatch, T), newCountdown(1), start(), paused, settle(start(), T + HOUR)]) {
      assert.ok(isTimerEntry(JSON.parse(JSON.stringify(e))), JSON.stringify(e));
    }
    const { endsAt: _endsAt, ...broken } = start() as Countdown & { status: 'running' };
    for (const e of [null, 1, {}, { kind: 'alarm' }, { kind: 'stopwatch' }, broken, { ...newStopwatch, laps: ['x'] }]) {
      assert.ok(!isTimerEntry(e), JSON.stringify(e));
    }
  });
});
