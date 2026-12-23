/**
 * The reminders without React: water, stretching or anything else, every so many minutes within the hours of a day. One
 * waits at a time: the next counts from the answer (Done or Later), so nobody comes back to a pile of them. Kept in the
 * timer store with their settings, so they come whatever page is open. Their time runs only while the app is on screen
 * (user's decision 2026-12-23): in the background and closed it stands, and nothing is said. Tested in reminder.test.ts.
 */
import { optionBoolean, optionNumber, optionString } from '../protocol/widget-kinds.ts';
import type { DashboardWidget } from '../protocol/types.ts';
import { MINUTE, SECOND, countdownText, lengthText } from './timers.ts';

export type ReminderDays = 'all' | 'weekdays' | 'weekend';

/** The widget's options, as the editor has them now. */
export interface ReminderPlan {
  name: string;
  /** "": none (turned off in the editor). */
  picture: string;
  /** Milliseconds from an answer to the next one. */
  every: number;
  /** Full hours of the device's time, 0 to 24; `to` not after `from`: past midnight. */
  from: number;
  to: number;
  days: ReminderDays;
  /** So many a day, then quiet until the next day; 0: no goal. */
  goal: number;
  /** How long doing it takes (milliseconds): counted down in the message as soon as it comes, and done at the end; 0: nothing to count. */
  takes: number;
  sound: boolean;
}

export type Reminder = {
  kind: 'reminder';
  plan: ReminderPlan;
  /** On the dashboard on screen; those of another dashboard stay quiet. */
  active: boolean;
  /** How many were done on `day` ("2026-12-22"); on another day none yet. */
  day: string;
  count: number;
  /** Since when the app is not on screen: from then on its time stands. */
  awayAt?: number;
} & (
  /** `since`: what the next one counts from; `finished`: when the countdown of the last one ended, while that is said. */
  | { status: 'waiting'; since: number; nextAt: number; finished?: number }
  | { status: 'due'; dueAt: number }
  /** Being done: the countdown runs. */
  | { status: 'running'; endsAt: number; total: number }
  | { status: 'paused' }
);

const LATER = 10 * MINUTE;
/** One sound twice (widgets/ringer.ts): a nudge, not a ring. */
const NUDGE_MS = 4 * SECOND;
/** The end of a countdown is said this long. */
const FINISHED_SHOWS = 6 * SECOND;
/** One that comes at the end of the hours still shows this long. */
const LAST_SHOWS = 30 * MINUTE;

export function reminderPlan(widget: DashboardWidget): ReminderPlan {
  const hour = (name: string, otherwise: number) => {
    const read = Number.parseInt(optionString(widget, name) ?? '', 10);
    return Number.isNaN(read) ? otherwise : read;
  };
  return {
    name: optionString(widget, 'text')?.trim() || 'Reminder',
    picture: optionBoolean(widget, 'art') === false ? '' : (optionString(widget, 'picture') ?? 'bell'),
    every: Math.max(SECOND, Math.round((optionNumber(widget, 'every') ?? 60) * 60) * SECOND),
    from: hour('from', 9),
    to: hour('to', 17),
    days: (optionString(widget, 'days') ?? 'all') as ReminderDays,
    goal: Math.round(optionNumber(widget, 'goal') ?? 0),
    takes: Math.round(optionNumber(widget, 'takes') ?? 0) * SECOND,
    sound: optionBoolean(widget, 'ring') ?? true,
  };
}

// The hours

interface Hours {
  start: number;
  end: number;
}

/** The hours that begin on the day of `at`, or so many days after it; undefined on a day without reminders. */
function hoursFrom(plan: ReminderPlan, at: number, days: number): Hours | undefined {
  const d = new Date(at);
  const [year, month, day] = [d.getFullYear(), d.getMonth(), d.getDate() + days];
  const weekday = new Date(year, month, day).getDay();
  const weekend = weekday === 0 || weekday === 6;
  if ((plan.days === 'weekdays' && weekend) || (plan.days === 'weekend' && !weekend)) return undefined;
  // Built from the parts of the date, so they stay right on the days the clocks change.
  return {
    start: new Date(year, month, day, plan.from).getTime(),
    end: new Date(year, month, day + (plan.to <= plan.from ? 1 : 0), plan.to).getTime(),
  };
}

/** The hours that are on at that moment (begun that day, or the day before and past midnight). */
function hoursAt(plan: ReminderPlan, at: number): Hours | undefined {
  return [hoursFrom(plan, at, 0), hoursFrom(plan, at, -1)].find(h => h && h.start <= at && at <= h.end);
}

/** The first one of the next hours that begin after that moment. */
function firstAfter(plan: ReminderPlan, at: number): number {
  for (let days = 0; days <= 8; days++) {
    const hours = hoursFrom(plan, at, days);
    if (hours && hours.start > at) return Math.min(hours.start + plan.every, hours.end);
  }
  return at + plan.every;
}

/** When the next one comes after an answer at `at`: after the wait, or the first of the next hours when these are over. */
export function nextReminder(plan: ReminderPlan, at: number, wait = plan.every): number {
  const hours = hoursAt(plan, at);
  return hours && at + wait <= hours.end ? at + wait : firstAfter(plan, at);
}

/** The first one after the day of `at`: the goal of that day is reached. */
function nextDay(plan: ReminderPlan, at: number): number {
  const d = new Date(at);
  return firstAfter(plan, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1);
}

/** Until when one that came is shown: to the end of its hours. */
function showsUntil(plan: ReminderPlan, dueAt: number): number {
  return Math.max(hoursAt(plan, dueAt)?.end ?? 0, dueAt + LAST_SHOWS);
}

// The state

export function dayOf(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function doneToday(entry: Reminder, now: number): number {
  return entry.day === dayOf(now) ? entry.count : 0;
}

const reached = (plan: ReminderPlan, count: number) => plan.goal > 0 && count >= plan.goal;

const common = ({ kind, plan, active, day, count }: Reminder) => ({ kind, plan, active, day, count });

function wait(entry: Reminder, since: number, nextAt: number): Reminder {
  return { ...common(entry), status: 'waiting', since, nextAt };
}

/** Waits for the next one from now on, or until the next day once the goal is reached. */
function waitFrom(entry: Reminder, now: number): Reminder {
  return wait(entry, now, reached(entry.plan, doneToday(entry, now)) ? nextDay(entry.plan, now) : nextReminder(entry.plan, now));
}

const SCHEDULE = ['every', 'from', 'to', 'days', 'goal'] as const;

/**
 * The reminder of a widget on the dashboard on screen: a new one, or the one there is with the options as they are now.
 * The same object when nothing changed.
 */
export function syncReminder(entry: Reminder | undefined, plan: ReminderPlan, now: number): Reminder {
  if (!entry) return waitFrom({ kind: 'reminder', plan, active: true, day: dayOf(now), count: 0, status: 'paused' }, now);
  const before = entry.plan;
  const same = (Object.keys(plan) as (keyof ReminderPlan)[]).every(name => plan[name] === before[name]);
  if (same && entry.active) return entry;
  // Changed in the editor while its time stands: it goes on standing.
  if (entry.awayAt !== undefined) return leaveReminder(syncReminder(returnReminder(entry, now), plan, now), now);

  const next: Reminder = { ...entry, plan, active: true };
  if (next.status === 'paused') return next;
  // Back on screen after another dashboard: what came meanwhile is gone.
  if (!entry.active) return waitFrom(next, now);
  if (next.status !== 'waiting' || SCHEDULE.every(name => plan[name] === before[name])) return next;
  const moved = reached(plan, doneToday(next, now)) ? nextDay(plan, now) : nextReminder(plan, next.since);
  return moved > now ? wait(next, next.since, moved) : waitFrom(next, now);
}

/** One of another dashboard, or of none: quiet. */
export function quietReminder(entry: Reminder): Reminder {
  return entry.active ? { ...entry, active: false } : entry;
}

/** The app goes off the screen: its time stands from now on. */
export function leaveReminder(entry: Reminder, now: number): Reminder {
  return entry.active && entry.status !== 'paused' && entry.awayAt === undefined ? { ...entry, awayAt: now } : entry;
}

/**
 * One read back from the storage. Without the moment the app went off the screen (it was stopped at once) its time stands
 * from the last one known: better a little later than overdue.
 */
export function savedReminder(entry: Reminder): Reminder {
  if (entry.status === 'paused') return entry;
  return leaveReminder(entry, entry.status === 'waiting' ? entry.since : entry.status === 'due' ? entry.dueAt : entry.endsAt - entry.total);
}

/** The app is on screen again: it goes on where it stood, or from the start when those hours are over. */
export function returnReminder(entry: Reminder, now: number): Reminder {
  const { awayAt, ...rest } = entry;
  if (awayAt === undefined) return entry;
  const back: Reminder = rest;
  if (!back.active || back.status === 'paused') return back;
  const { plan } = back;
  const away = Math.max(0, now - awayAt);
  if (back.status === 'waiting') {
    const next = hoursAt(plan, back.nextAt);
    // In hours shorter than the wait it comes once, at their end, however long the app was on screen.
    if (next && next.end - next.start < plan.every && back.nextAt > now) return wait(back, back.since, back.nextAt);
    const hours = hoursAt(plan, awayAt);
    const counted = hours !== undefined && back.nextAt <= hours.end && now <= hours.end;
    return counted ? wait(back, back.since + away, nextReminder(plan, now, Math.max(0, back.nextAt - awayAt))) : waitFrom(back, now);
  }
  const cameAt = back.status === 'due' ? back.dueAt : back.endsAt - back.total;
  if (now >= showsUntil(plan, cameAt)) return waitFrom(back, now);
  return back.status === 'due' ? back : { ...back, endsAt: back.endsAt + away };
}

/** It is done, also before it came: one more today, and the next counts from now. */
export function doneReminder(entry: Reminder, now: number): Reminder {
  const counted: Reminder = { ...entry, day: dayOf(now), count: doneToday(entry, now) + 1 };
  return counted.status === 'paused' ? counted : waitFrom(counted, now);
}

/** The day from the start: none done, and the next counts from now. Paused stays paused. */
export function resetReminder(entry: Reminder, now: number): Reminder {
  const empty: Reminder = { ...entry, day: dayOf(now), count: 0 };
  return empty.status === 'paused' ? empty : waitFrom(empty, now);
}

/** Puts the message about the end of the countdown away. */
export function dismissReminder(entry: Reminder): Reminder {
  return entry.status === 'waiting' && entry.finished !== undefined ? wait(entry, entry.since, entry.nextAt) : entry;
}

export function laterReminder(entry: Reminder, now: number): Reminder {
  return wait(entry, now, nextReminder(entry.plan, now, LATER));
}

export function toggleReminder(entry: Reminder, now: number): Reminder {
  return entry.status === 'paused' ? waitFrom(entry, now) : { ...common(entry), status: 'paused' };
}

/**
 * Brings the one whose time has come, and drops one nobody answered when its hours are over. One with a countdown needs
 * no tap (user's decision 2026-12-22): it counts from the moment it shows.
 */
export function settleReminder(entry: Reminder, now: number): Reminder {
  if (!entry.active || entry.status === 'paused' || entry.awayAt !== undefined) return entry;
  if (entry.status === 'running') {
    if (entry.endsAt > now) return entry;
    const done = doneReminder(entry, entry.endsAt);
    return now < entry.endsAt + FINISHED_SHOWS ? ({ ...done, finished: entry.endsAt } as Reminder) : done;
  }
  if (entry.status === 'waiting' && entry.finished !== undefined && now >= entry.finished + FINISHED_SHOWS) return dismissReminder(entry);
  const dueAt = entry.status === 'due' ? entry.dueAt : entry.nextAt;
  if (dueAt > now) return entry;
  if (now >= showsUntil(entry.plan, dueAt)) return waitFrom(entry, now);
  const { takes } = entry.plan;
  if (takes > 0) return { ...common(entry), status: 'running', endsAt: now + takes, total: takes };
  return entry.status === 'due' ? entry : { ...common(entry), status: 'due', dueAt };
}

/** When settleReminder has something to do next. */
export function reminderNext(entry: Reminder): number | undefined {
  if (!entry.active || entry.status === 'paused' || entry.awayAt !== undefined) return undefined;
  if (entry.status === 'running') return entry.endsAt;
  // Already here when the editor gave it a countdown: that starts at once.
  if (entry.status === 'due') return entry.plan.takes > 0 ? entry.dueAt : showsUntil(entry.plan, entry.dueAt);
  return entry.finished === undefined ? entry.nextAt : Math.min(entry.nextAt, entry.finished + FINISHED_SHOWS);
}

// Texts

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "3/8" with a goal, "3×" without one, nothing before the first. */
function countText(plan: ReminderPlan, count: number): string {
  if (plan.goal > 0) return `${count}/${plan.goal}`;
  return count > 0 ? `${count}×` : '';
}

/** When it comes: "24 min", "Now", "Tomorrow", "Monday", "Paused", or "Done" for today. */
function whenText(entry: Reminder, now: number): string {
  if (entry.status === 'paused') return 'Paused';
  if (entry.status === 'due') return 'Now';
  if (entry.status === 'running') return countdownText(Math.min(entry.total, Math.max(0, entry.endsAt - now)));
  if (reached(entry.plan, doneToday(entry, now))) return 'Done';
  const left = Math.max(1, Math.ceil((entry.nextAt - now) / MINUTE)) * MINUTE;
  if (dayOf(entry.nextAt) === dayOf(now) || left <= 180 * MINUTE) return lengthText(left);
  const d = new Date(now);
  const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return dayOf(entry.nextAt) === dayOf(tomorrow) ? 'Tomorrow' : DAY_NAMES[new Date(entry.nextAt).getDay()];
}

export interface ReminderLook {
  text: string;
  /** The picture has its eyes closed: paused, or out of its hours. */
  resting: boolean;
  /** How full the glass is; undefined without a goal. */
  part: number | undefined;
}

/** What the card shows; without an entry (the editor's preview) the start of a day. */
export function reminderLook(plan: ReminderPlan, entry: Reminder | undefined, now: number): ReminderLook {
  const count = entry ? doneToday(entry, now) : 0;
  const when = entry ? whenText(entry, now) : lengthText(plan.every);
  return {
    text: [when, countText(plan, count)].filter(Boolean).join(' · '),
    resting: entry !== undefined && entry.status !== 'due' && entry.status !== 'running' && (entry.status === 'paused' || (hoursAt(plan, now) === undefined && !reached(plan, count))),
    part: plan.goal > 0 ? Math.min(1, count / plan.goal) : undefined,
  };
}

export interface ReminderMessage {
  title: string;
  detail: string;
  ringUntil: number | undefined;
  /** due and running (the countdown): Later and Done; finished: only OK. */
  step: 'due' | 'running' | 'finished';
}

/** What to say over the screens; undefined: nothing. */
export function reminderMessage(entry: Reminder, now: number): ReminderMessage | undefined {
  if (!entry.active || entry.status === 'paused') return undefined;
  const count = doneToday(entry, now);
  const { name, goal, sound } = entry.plan;
  const today = goal > 0 ? `${count} of ${goal} today` : count > 0 ? `${count} today` : '';
  const rings = (from: number) => (sound ? from + NUDGE_MS : undefined);
  if (entry.status === 'running') return { title: name, detail: today, ringUntil: rings(entry.endsAt - entry.total), step: 'running' };
  if (entry.status === 'due') return { title: name, detail: today || 'Time for it', ringUntil: rings(entry.dueAt), step: 'due' };
  if (entry.finished === undefined) return undefined;
  return { title: name, detail: `Done · ${today}`, ringUntil: rings(entry.finished), step: 'finished' };
}

/** Whether something read from the device's storage is a reminder this version can use. */
export function isReminder(e: Record<string, unknown>): boolean {
  const numbers = (from: Record<string, unknown>, ...names: string[]) => names.every(name => Number.isFinite(from[name]));
  const plan = e.plan as Record<string, unknown> | null | undefined;
  if (typeof plan !== 'object' || plan === null) return false;
  if (typeof plan.name !== 'string' || typeof plan.picture !== 'string' || typeof plan.sound !== 'boolean') return false;
  if (!numbers(plan, 'every', 'from', 'to', 'goal', 'takes') || (plan.every as number) < SECOND) return false;
  if (!['all', 'weekdays', 'weekend'].includes(plan.days as string)) return false;
  if (typeof e.active !== 'boolean' || typeof e.day !== 'string' || !numbers(e, 'count')) return false;
  if (e.awayAt !== undefined && !numbers(e, 'awayAt')) return false;
  if (e.status === 'waiting') return numbers(e, 'since', 'nextAt') && (e.finished === undefined || numbers(e, 'finished'));
  if (e.status === 'running') return numbers(e, 'endsAt', 'total');
  return e.status === 'paused' || (e.status === 'due' && numbers(e, 'dueAt'));
}
