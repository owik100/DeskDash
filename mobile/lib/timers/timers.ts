/**
 * The stopwatch and the timer, without React: what they keep, what a tap does to it, and their texts. They keep points
 * in time ("ends at 14:27"), never a running count, so nothing has to tick for them to be right: another page, another
 * screen or a closed app cost nothing. Every function takes the moment it happens at. Tested in timers.test.ts.
 */

export interface Stopwatch {
  kind: 'stopwatch';
  /** Null while paused. */
  startedAt: number | null;
  /** Milliseconds counted before startedAt. */
  elapsed: number;
  /** The whole time at each lap, the first lap first. */
  laps: readonly number[];
}

/** What the alert needs when the time is up, on whatever screen: kept from the start, so edits don't touch a running one. */
interface Alert {
  name: string;
  sound: boolean;
}

export type Countdown = {
  kind: 'timer';
  /** The time it starts with, and goes back to. */
  length: number;
  /** The widget's first ready time when `length` was chosen: when it is another one now, `length` no longer counts. */
  base: number;
} & (
  | { status: 'idle' }
  /** total: what the whole countdown is, minutes added on the way too. */
  | ({ status: 'running'; since: number; endsAt: number; total: number } & Alert)
  | ({ status: 'paused'; left: number; total: number } & Alert)
  | ({ status: 'done'; endedAt: number } & Alert)
);

export type TimerEntry = Stopwatch | Countdown;

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const MIN_LENGTH = 10 * SECOND;
export const MAX_LENGTH = 24 * HOUR;
export const MAX_LAPS = 99;
/**
 * A finished timer rings this long at most (user's decision 2026-12-22), counted from its end: one that ended while the
 * app was closed is silent.
 */
export const RING_MS = 30 * SECOND;

// Stopwatch

export const newStopwatch: Stopwatch = { kind: 'stopwatch', startedAt: null, elapsed: 0, laps: [] };

export function stopwatchTime(watch: Stopwatch, now: number): number {
  return watch.elapsed + (watch.startedAt === null ? 0 : Math.max(0, now - watch.startedAt));
}

export function toggleStopwatch(watch: Stopwatch, now: number): Stopwatch {
  return watch.startedAt === null
    ? { ...watch, startedAt: now }
    : { ...watch, startedAt: null, elapsed: stopwatchTime(watch, now) };
}

/** Marks a lap; nothing while paused, or with too many. */
export function lapStopwatch(watch: Stopwatch, now: number): Stopwatch {
  if (watch.startedAt === null || watch.laps.length >= MAX_LAPS) return watch;
  return { ...watch, laps: [...watch.laps, stopwatchTime(watch, now)] };
}

/** The newest laps, the newest first: its number and its own length. */
export function lastLaps(watch: Stopwatch, count: number): { number: number; time: number }[] {
  return watch.laps
    .map((at, i) => ({ number: i + 1, time: at - (watch.laps[i - 1] ?? 0) }))
    .slice(Math.max(0, watch.laps.length - count))
    .reverse();
}

// Timer

export function newCountdown(base: number): Countdown {
  return { kind: 'timer', status: 'idle', length: base, base };
}

export function setLength(timer: Countdown, length: number, base: number): Countdown {
  if (timer.status !== 'idle') return timer;
  return { kind: 'timer', status: 'idle', length: Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, length)), base };
}

/** The next length for − or +: by 10 s under a minute, by 1 min up to an hour, by 5 min above, on round numbers. */
export function stepLength(length: number, direction: 1 | -1): number {
  const at = direction === 1 ? length : length - 1;
  const step = at < MINUTE ? 10 * SECOND : at < HOUR ? MINUTE : 5 * MINUTE;
  const next = direction === 1 ? (Math.floor(length / step) + 1) * step : (Math.ceil(length / step) - 1) * step;
  return Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, next));
}

/** The ready time after this length, the first one after the last or after a length of its own. */
export function nextReady(ready: readonly number[], length: number): number {
  return ready[(ready.indexOf(length) + 1) % ready.length] ?? length;
}

/** What is left: all of it before the start, 0 when the time is up. */
export function timeLeft(timer: Countdown, now: number): number {
  switch (timer.status) {
    case 'idle':
      return timer.length;
    case 'running':
      return Math.max(0, timer.endsAt - Math.max(now, timer.since));
    case 'paused':
      return timer.left;
    case 'done':
      return 0;
  }
}

/** The part of the countdown still left, 1 to 0. */
export function partLeft(timer: Countdown, now: number): number {
  if (timer.status === 'idle') return 1;
  if (timer.status === 'done') return 0;
  return timer.total > 0 ? Math.min(1, timeLeft(timer, now) / timer.total) : 0;
}

/** Start, pause, go on; on a finished one: back to the beginning. */
export function toggleCountdown(timer: Countdown, now: number, alert: Alert): Countdown {
  const { kind, length, base } = timer;
  switch (timer.status) {
    case 'idle':
      return { kind, length, base, status: 'running', since: now, endsAt: now + length, total: length, ...alert };
    case 'running': {
      const { name, sound, total } = timer;
      return { kind, length, base, status: 'paused', left: timeLeft(timer, now), total, name, sound };
    }
    case 'paused': {
      const { name, sound, total, left } = timer;
      return { kind, length, base, status: 'running', since: now, endsAt: now + left, total, name, sound };
    }
    case 'done':
      return resetCountdown(timer);
  }
}

export function resetCountdown(timer: Countdown): Countdown {
  return { kind: 'timer', status: 'idle', length: timer.length, base: timer.base };
}

/** One more minute: a running or paused one gets longer, a finished one runs again for that minute. */
export function addMinute(timer: Countdown, now: number): Countdown {
  if (timer.status === 'idle') return timer;
  const left = Math.min(MAX_LENGTH, timeLeft(timer, now) + MINUTE);
  const { kind, length, base, name, sound } = timer;
  if (timer.status === 'paused') return { ...timer, left, total: Math.max(timer.total, left) };
  const total = timer.status === 'running' ? Math.max(timer.total, left) : left;
  return { kind, length, base, status: 'running', since: now, endsAt: now + left, total, name, sound };
}

/** A running timer whose end has passed, as finished; anything else as it is. */
export function settle(entry: TimerEntry, now: number): TimerEntry {
  if (entry.kind !== 'timer' || entry.status !== 'running' || entry.endsAt > now) return entry;
  const { kind, length, base, name, sound, endsAt } = entry;
  return { kind, length, base, status: 'done', endedAt: endsAt, name, sound };
}

/** When the next running timer ends; undefined when none runs. */
export function nextEnd(entries: Iterable<TimerEntry>): number | undefined {
  let next: number | undefined;
  for (const e of entries) {
    if (e.kind === 'timer' && e.status === 'running' && (next === undefined || e.endsAt < next)) next = e.endsAt;
  }
  return next;
}

/** How long a finished timer still rings; 0 or less: it is silent. */
export function ringLeft(timer: Countdown, now: number): number {
  return timer.status === 'done' && timer.sound ? timer.endedAt + RING_MS - now : 0;
}

/**
 * What the top bar shows of one dashboard's timers: the running one that ends first, else a running stopwatch, else
 * nothing. Keys are "dashboardId/widgetId".
 */
export function headTimer(entries: ReadonlyMap<string, TimerEntry>, dashboardId: string): { widgetId: string; entry: TimerEntry } | undefined {
  const prefix = `${dashboardId}/`;
  const running = [...entries]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, entry]) => ({ widgetId: key.slice(prefix.length), entry }));
  let first: { widgetId: string; entry: Countdown & { status: 'running' } } | undefined;
  for (const { widgetId, entry } of running) {
    if (entry.kind === 'timer' && entry.status === 'running' && (!first || entry.endsAt < first.entry.endsAt)) first = { widgetId, entry };
  }
  return first ?? running.find(({ entry }) => entry.kind === 'stopwatch' && entry.startedAt !== null);
}

// Texts

const two = (n: number) => String(n).padStart(2, '0');

function parts(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  return h > 0 ? `${h}:${two(m)}:${two(seconds % 60)}` : `${m}:${two(seconds % 60)}`;
}

/** 65400 → "1:05" or "1:05.4"; from an hour "1:02:05", without tenths. */
export function stopwatchText(ms: number, tenths: boolean): string {
  const text = parts(Math.floor(ms / SECOND));
  return tenths && ms < HOUR ? `${text}.${Math.floor(ms / 100) % 10}` : text;
}

/** What is left, rounded up: "0:01" until the very end, and a 5-minute timer starts at "5:00". */
export function countdownText(ms: number): string {
  return parts(Math.ceil(ms / SECOND));
}

/** "5 min", "1 h 30 min", "30 s", "1 min 30 s". */
export function lengthText(ms: number): string {
  const s = Math.round(ms / SECOND);
  const words = [
    [Math.floor(s / 3600), 'h'],
    [Math.floor(s / 60) % 60, 'min'],
    [s % 60, 's'],
  ] as const;
  return words.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`).join(' ') || '0 s';
}

/** For a small button: "5m", "30s", "1h", "90m", "1:30" (a minute and a half). */
export function shortLength(ms: number): string {
  if (ms < MINUTE) return `${Math.round(ms / SECOND)}s`;
  if (ms % HOUR === 0) return `${ms / HOUR}h`;
  return ms % MINUTE === 0 ? `${ms / MINUTE}m` : countdownText(ms);
}

/** When it ended, for the alert: "Time's up" in the first minute, then "Ended 12 min ago". */
export function endedText(endedAt: number, now: number): string {
  const minutes = Math.floor((now - endedAt) / MINUTE);
  if (minutes < 1) return "Time's up";
  return `Ended ${lengthText(minutes * MINUTE)} ago`;
}

/** Whether something read from the device's storage is an entry this version can use. */
export function isTimerEntry(value: unknown): value is TimerEntry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  const number = (...names: string[]) => names.every(name => Number.isFinite(e[name]));
  if (e.kind === 'stopwatch') {
    return (e.startedAt === null || number('startedAt')) && number('elapsed') && Array.isArray(e.laps) && e.laps.every(Number.isFinite);
  }
  if (e.kind !== 'timer' || !number('length', 'base')) return false;
  if (e.status === 'idle') return true;
  if (typeof e.name !== 'string' || typeof e.sound !== 'boolean') return false;
  if (e.status === 'running') return number('since', 'endsAt', 'total');
  if (e.status === 'paused') return number('left', 'total');
  return e.status === 'done' && number('endedAt');
}
