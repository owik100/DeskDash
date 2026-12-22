import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dismissPomodoro,
  nextPhase,
  pomodoroLeft,
  pomodoroMessage,
  pomodoroNext,
  pomodoroPlan,
  roundsDone,
  settlePomodoro,
  skipPhase,
  togglePomodoro,
  type Phase,
  type Pomodoro,
  type PomodoroPlan,
} from './pomodoro.ts';
import { HOUR, MINUTE, RING_MS, SECOND } from './timers.ts';

const T = 1_800_000_000_000;
const plan: PomodoroPlan = { focus: 25 * MINUTE, break: 5 * MINUTE, long: 15 * MINUTE, rounds: 2, auto: false, name: 'Work', sound: true };
const autoPlan = { ...plan, auto: true };
const begin = (p = plan) => togglePomodoro(undefined, T, p);

describe('a set', () => {
  it('goes focus, break, focus, long break, then the first focus again', () => {
    const steps: string[] = [];
    let step: { phase: Phase; round: number } = { phase: 'focus', round: 1 };
    for (let i = 0; i < 5; i++) {
      steps.push(`${step.phase} ${step.round}`);
      step = nextPhase(step, 2);
    }
    assert.deepEqual(steps, ['focus 1', 'break 1', 'focus 2', 'long 2', 'focus 1']);
    assert.deepEqual(nextPhase({ phase: 'focus', round: 1 }, 1), { phase: 'long', round: 1 });
  });

  it('counts the rounds of focus that are done', () => {
    const done = (phase: Phase, round: number) => roundsDone({ ...begin(), phase, round } as Pomodoro);
    assert.deepEqual([roundsDone(undefined), done('focus', 1), done('break', 1), done('focus', 2), done('long', 2)], [0, 0, 1, 1, 2]);
  });

  it('pauses and goes on with what was left', () => {
    const paused = togglePomodoro(begin(), T + 10 * MINUTE, plan);
    assert.equal(pomodoroLeft(paused, T + HOUR), 15 * MINUTE);
    const on = togglePomodoro(paused, T + HOUR, plan);
    assert.equal(on.status === 'running' && on.endsAt, T + HOUR + 15 * MINUTE);
  });

  it('skips to the next phase, and out of the long break to the end', () => {
    const first = skipPhase(begin(), T + MINUTE)!;
    assert.deepEqual([first.phase, first.status, pomodoroLeft(first, T + MINUTE)], ['break', 'running', 5 * MINUTE]);
    const long = skipPhase(skipPhase(first, T)!, T)!;
    assert.equal(long.phase, 'long');
    assert.equal(skipPhase(long, T), null);
  });
});

describe('the end of a phase', () => {
  it('waits for a tap with the next phase ready', () => {
    const waiting = settlePomodoro(begin(), T + 3 * HOUR);
    assert.deepEqual([waiting.status, waiting.phase, pomodoroLeft(waiting, 0)], ['waiting', 'break', 5 * MINUTE]);
    assert.equal(pomodoroNext(waiting), undefined);
    assert.deepEqual(pomodoroMessage(waiting), {
      title: 'Focus is done',
      detail: 'Next: Break, 5 min',
      ringUntil: T + 25 * MINUTE + RING_MS,
      start: 'Start break',
    });
    const quiet = dismissPomodoro(waiting)!;
    assert.equal(pomodoroMessage(quiet), undefined);
    const resting = togglePomodoro(quiet, T + 3 * HOUR, plan);
    assert.deepEqual([resting.status, resting.phase], ['running', 'break']);
  });

  it('is silent without the sound', () => {
    const waiting = settlePomodoro(begin({ ...plan, sound: false }), T + HOUR);
    assert.equal(pomodoroMessage(waiting)?.ringUntil, undefined);
  });

  it('passes into the next phase by itself with auto, from the very moment the last one ended', () => {
    const later = settlePomodoro(begin(autoPlan), T + 25 * MINUTE + 400);
    assert.ok(later.status === 'running' && later.phase === 'break' && later.endsAt === T + 30 * MINUTE);
    const message = pomodoroMessage(later);
    assert.deepEqual([message?.title, message?.detail, message?.start], ['Focus is done', 'Now: Break, 5 min', undefined]);
    assert.ok(message!.ringUntil! < T + 25 * MINUTE + RING_MS, 'a short sound');
  });

  it('takes the message with auto away by itself, or with a tap', () => {
    const later = settlePomodoro(begin(autoPlan), T + 25 * MINUTE);
    assert.equal(pomodoroNext(later), T + 25 * MINUTE + RING_MS);
    const gone = settlePomodoro(later, T + 25 * MINUTE + RING_MS);
    assert.equal(pomodoroMessage(gone), undefined);
    assert.equal(pomodoroNext(gone), T + 30 * MINUTE);
    assert.equal(pomodoroMessage(dismissPomodoro(later)!), undefined);
    assert.equal(settlePomodoro(gone, T + 26 * MINUTE), gone);
  });

  it('catches up after the app was closed: the right phase, without old messages', () => {
    // 25 + 5 + 10 of the second focus.
    const second = settlePomodoro(begin(autoPlan), T + 40 * MINUTE);
    assert.deepEqual([second.phase, second.round, pomodoroLeft(second, T + 40 * MINUTE)], ['focus', 2, 15 * MINUTE]);
    assert.equal(pomodoroMessage(second), undefined);
  });

  it('never starts a new set by itself', () => {
    const over = settlePomodoro(begin(autoPlan), T + 100 * HOUR);
    assert.ok(over.status === 'waiting' && over.phase === 'focus' && over.round === 1);
    assert.equal(over.endedAt, T + 70 * MINUTE);
    assert.deepEqual([pomodoroMessage(over)?.title, pomodoroMessage(over)?.start], ['All rounds done', undefined]);
    assert.equal(dismissPomodoro(over), null);
  });

  it('new options count from the next set, not inside one', () => {
    const other = { ...plan, focus: 50 * MINUTE, break: 10 * MINUTE };
    const waiting = settlePomodoro(begin(), T + HOUR);
    assert.equal(togglePomodoro(waiting, T + HOUR, other).plan.break, 5 * MINUTE);
    const over = settlePomodoro(begin(autoPlan), T + 100 * HOUR);
    assert.equal(togglePomodoro(over, T + 100 * HOUR, other).plan, other);
  });
});

describe('pomodoroPlan', () => {
  it('turns minutes into whole seconds and rounds into a whole number', () => {
    const rest = { auto: false, name: 'Work', sound: true };
    const made = pomodoroPlan({ focus: 25, break: 0.25, long: 0.001 }, 3.4, rest);
    assert.deepEqual(made, { focus: 25 * MINUTE, break: 15 * SECOND, long: SECOND, rounds: 3, ...rest });
  });
});
