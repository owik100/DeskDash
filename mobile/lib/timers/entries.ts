/**
 * Everything of the device that counts time, as the store keeps it: what each kind needs done when its time comes, and
 * what the top bar shows. Tested in entries.test.ts.
 */
import { isPomodoro, pomodoroLeft, pomodoroNext, settlePomodoro, type Pomodoro } from './pomodoro.ts';
import { isReminder, reminderNext, settleReminder, type Reminder } from './reminder.ts';
import {
  countdownText,
  isCountdown,
  isStopwatch,
  settleCountdown,
  stopwatchText,
  stopwatchTime,
  timeLeft,
  type Countdown,
  type Stopwatch,
} from './timers.ts';

export type TimerEntry = Stopwatch | Countdown | Pomodoro | Reminder;

/** The entry as it is at that moment: a timer or a phase whose end has passed is finished; the same object when nothing did. */
export function settle(entry: TimerEntry, now: number): TimerEntry {
  if (entry.kind === 'timer') return settleCountdown(entry, now);
  if (entry.kind === 'reminder') return settleReminder(entry, now);
  return entry.kind === 'pomodoro' ? settlePomodoro(entry, now) : entry;
}

/** When settle has something to do next; undefined when nothing runs. */
export function nextEnd(entries: Iterable<TimerEntry>): number | undefined {
  let next: number | undefined;
  for (const e of entries) {
    const at = e.kind === 'pomodoro' ? pomodoroNext(e) : e.kind === 'reminder' ? reminderNext(e) : runningEnd(e);
    if (at !== undefined && (next === undefined || at < next)) next = at;
  }
  return next;
}

/** When a running timer or phase ends; undefined for the rest (a reminder is no countdown one waits for). */
export function runningEnd(entry: TimerEntry): number | undefined {
  return entry.kind !== 'stopwatch' && entry.status === 'running' ? entry.endsAt : undefined;
}

/**
 * What the top bar shows of one dashboard: the running timer or pomodoro that ends first, else a running stopwatch,
 * else nothing. Keys are "dashboardId/widgetId".
 */
export function headTimer(entries: ReadonlyMap<string, TimerEntry>, dashboardId: string): { widgetId: string; entry: TimerEntry } | undefined {
  const prefix = `${dashboardId}/`;
  const here = [...entries]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, entry]) => ({ widgetId: key.slice(prefix.length), entry, end: runningEnd(entry) }));
  const counting = here.filter(e => e.end !== undefined).sort((a, b) => a.end! - b.end!);
  const shown = counting[0] ?? here.find(({ entry }) => entry.kind === 'stopwatch' && entry.startedAt !== null);
  return shown && { widgetId: shown.widgetId, entry: shown.entry };
}

/** Its time in the top bar. */
export function headText(entry: TimerEntry, now: number): string {
  if (entry.kind === 'stopwatch') return stopwatchText(stopwatchTime(entry, now), false);
  if (entry.kind === 'reminder') return '';
  return countdownText(entry.kind === 'timer' ? timeLeft(entry, now) : pomodoroLeft(entry, now));
}

/** Whether something read from the device's storage is an entry this version can use. */
export function isTimerEntry(value: unknown): value is TimerEntry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  if (e.kind === 'reminder') return isReminder(e);
  return e.kind === 'stopwatch' ? isStopwatch(e) : e.kind === 'timer' ? isCountdown(e) : e.kind === 'pomodoro' && isPomodoro(e);
}
