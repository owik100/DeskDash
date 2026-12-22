/**
 * The pomodoro without React: rounds of focus and breaks, a long break after the last round. Like the timer it keeps
 * points in time, so it goes on by itself on any page and with the app closed. No entry: not started. Tested in
 * pomodoro.test.ts.
 */
import { MINUTE, SECOND, lengthText } from './timers.ts';

export type Phase = 'focus' | 'break' | 'long';

/** How a set goes, from the widget's options; kept from its start, so edits count from the next set. */
export interface PomodoroPlan {
  /** Milliseconds of each phase. */
  focus: number;
  break: number;
  long: number;
  /** Rounds of focus before the long break. */
  rounds: number;
  /** The next phase starts by itself. */
  auto: boolean;
  name: string;
  sound: boolean;
  /** Whether the message has the tomato, as the card (option "art"); left out: it has. */
  art?: boolean;
}

export type Pomodoro = {
  kind: 'pomodoro';
  plan: PomodoroPlan;
  phase: Phase;
  /** The round of the phase, from 1; a break belongs to the focus before it. */
  round: number;
} & (
  /** ended: with auto, when the phase before this one ended, while that is still being said. */
  | { status: 'running'; since: number; endsAt: number; ended?: number }
  | { status: 'paused'; left: number }
  /** The phase before this one ended at endedAt and this one waits for a tap; quiet: the message was put away. */
  | { status: 'waiting'; endedAt: number; quiet: boolean }
);

export const PHASE_NAMES: Record<Phase, string> = { focus: 'Focus', break: 'Break', long: 'Long break' };
/**
 * A phase ends with one sound, not a ring to be stopped each time (user's decision 2026-12-22): over before the ringer
 * would play it again (widgets/ringer.ts: 1.4 s and a pause of 1 s).
 */
const SOUND_MS = 2200;
/** With auto the message goes by itself after this long. */
const MESSAGE_MS = 30 * SECOND;

interface Step {
  phase: Phase;
  round: number;
}

/** What comes after a phase; after the long break the first focus of a new set. */
export function nextPhase({ phase, round }: Step, rounds: number): Step {
  if (phase === 'focus') return { phase: round >= rounds ? 'long' : 'break', round };
  return phase === 'break' ? { phase: 'focus', round: round + 1 } : { phase: 'focus', round: 1 };
}

/** The phase before the one that waits or has just begun. */
function phaseBefore({ phase, round }: Step): Phase {
  return phase !== 'focus' ? 'focus' : round === 1 ? 'long' : 'break';
}

/** At the first focus nothing of the set is done. */
const setStart = ({ phase, round }: Step) => phase === 'focus' && round === 1;

function run(plan: PomodoroPlan, step: Step, now: number, left = plan[step.phase]): Pomodoro {
  return { kind: 'pomodoro', plan, ...step, status: 'running', since: now, endsAt: now + left };
}

/** Start, pause, go on; `plan` is the one of the options now, taken by a new set. */
export function togglePomodoro(entry: Pomodoro | undefined, now: number, plan: PomodoroPlan): Pomodoro {
  if (!entry) return run(plan, { phase: 'focus', round: 1 }, now);
  const step = { phase: entry.phase, round: entry.round };
  switch (entry.status) {
    case 'running':
      return { kind: 'pomodoro', plan: entry.plan, ...step, status: 'paused', left: pomodoroLeft(entry, now) };
    case 'paused':
      return run(entry.plan, step, now, entry.left);
    case 'waiting':
      return run(setStart(step) ? plan : entry.plan, step, now);
  }
}

/** Leaves the phase out and starts the next one; null after the long break: the set is over. */
export function skipPhase(entry: Pomodoro, now: number): Pomodoro | null {
  if (entry.phase === 'long') return null;
  return run(entry.plan, nextPhase(entry, entry.plan.rounds), now);
}

/** Puts the message about the phase that ended away; null when that was the end of the set. */
export function dismissPomodoro(entry: Pomodoro): Pomodoro | null {
  if (entry.status === 'waiting') return setStart(entry) ? null : { ...entry, quiet: true };
  if (entry.status !== 'running' || entry.ended === undefined) return entry;
  const { ended: _ended, ...rest } = entry;
  return rest;
}

export function pomodoroLeft(entry: Pomodoro, now: number): number {
  switch (entry.status) {
    case 'running':
      return Math.max(0, entry.endsAt - Math.max(now, entry.since));
    case 'paused':
      return entry.left;
    case 'waiting':
      return entry.plan[entry.phase];
  }
}

/** Rounds of focus done in this set. */
export function roundsDone(entry: Pomodoro | undefined): number {
  return entry ? entry.round - (entry.phase === 'focus' ? 1 : 0) : 0;
}

/**
 * Passes the phases whose end has gone by: to the next one, running from that end with auto, else waiting for a tap.
 * A set never starts again by itself: one left alone ends with its long break.
 */
export function settlePomodoro(entry: Pomodoro, now: number): Pomodoro {
  let at = entry;
  while (at.status === 'running' && at.endsAt <= now) {
    const step = nextPhase(at, at.plan.rounds);
    const end = at.endsAt;
    at =
      at.plan.auto && !setStart(step)
        ? { kind: 'pomodoro', plan: at.plan, ...step, status: 'running', since: end, endsAt: end + at.plan[step.phase], ended: end }
        : { kind: 'pomodoro', plan: at.plan, ...step, status: 'waiting', endedAt: end, quiet: false };
  }
  // The message with auto goes by itself.
  if (at.status === 'running' && at.ended !== undefined && at.ended + MESSAGE_MS <= now) return dismissPomodoro(at) ?? at;
  return at;
}

/** When settlePomodoro has something to do next. */
export function pomodoroNext(entry: Pomodoro): number | undefined {
  if (entry.status !== 'running') return undefined;
  return entry.ended === undefined ? entry.endsAt : Math.min(entry.endsAt, entry.ended + MESSAGE_MS);
}

export interface PomodoroMessage {
  title: string;
  detail: string;
  /** Until when its one sound may play; nothing: silent. */
  ringUntil: number | undefined;
  /** The button that starts what comes next; none when it runs already, or the set is over. */
  start: string | undefined;
}

/** What to say over the screens about the phase that has just ended; undefined: nothing. */
export function pomodoroMessage(entry: Pomodoro): PomodoroMessage | undefined {
  const ended = entry.status === 'waiting' ? (entry.quiet ? undefined : entry.endedAt) : entry.status === 'running' ? entry.ended : undefined;
  if (ended === undefined) return undefined;
  const before = phaseBefore(entry);
  const next = `${PHASE_NAMES[entry.phase]}, ${lengthText(entry.plan[entry.phase])}`;
  const over = before === 'long';
  return {
    title: over ? 'All rounds done' : before === 'focus' ? 'Focus is done' : 'The break is over',
    detail: over ? entry.plan.name : entry.status === 'running' ? `Now: ${next}` : `Next: ${next}`,
    ringUntil: entry.plan.sound ? ended + SOUND_MS : undefined,
    start: over || entry.status === 'running' ? undefined : entry.phase === 'focus' ? 'Start focus' : 'Start break',
  };
}

/** Minutes from the options as a plan, with rounds as a whole number. */
export function pomodoroPlan(
  minutes: { focus: number; break: number; long: number },
  rounds: number,
  rest: Pick<PomodoroPlan, 'auto' | 'name' | 'sound' | 'art'>,
): PomodoroPlan {
  const ms = (n: number) => Math.max(SECOND, Math.round((n * MINUTE) / SECOND) * SECOND);
  return { focus: ms(minutes.focus), break: ms(minutes.break), long: ms(minutes.long), rounds: Math.max(1, Math.round(rounds)), ...rest };
}

/** Whether something read from the device's storage is a pomodoro this version can use. */
export function isPomodoro(value: Record<string, unknown>): boolean {
  const number = (from: Record<string, unknown>, ...names: string[]) => names.every(name => Number.isFinite(from[name]));
  const plan = value.plan as Record<string, unknown> | null | undefined;
  if (typeof plan !== 'object' || plan === null || typeof plan.name !== 'string') return false;
  // Lengths over zero: settlePomodoro goes phase by phase.
  if (!['focus', 'break', 'long', 'rounds'].every(name => typeof plan[name] === 'number' && (plan[name] as number) >= 1)) return false;
  if (typeof plan.auto !== 'boolean' || typeof plan.sound !== 'boolean') return false;
  if (!['focus', 'break', 'long'].includes(value.phase as string) || !number(value, 'round')) return false;
  if (value.status === 'running') return number(value, 'since', 'endsAt') && (value.ended === undefined || number(value, 'ended'));
  if (value.status === 'paused') return number(value, 'left');
  return value.status === 'waiting' && number(value, 'endedAt') && typeof value.quiet === 'boolean';
}
