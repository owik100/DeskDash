/**
 * Every stopwatch, timer, pomodoro and reminder of this device by "dashboardId/widgetId", outside React and outside the pages, so they go
 * on whatever is on screen. Saved at each change (a start, a pause; never while it only runs) and read back when the
 * app opens. The storage is passed in: tested under Node (timer-store.test.ts); the app's one is in use-timers.ts.
 */
import type { TextStorage } from '../saved-dashboard.ts';
import { isTimerEntry, settle, type TimerEntry } from './entries.ts';
import { leaveReminder, quietReminder, returnReminder, savedReminder, syncReminder, type Reminder, type ReminderPlan } from './reminder.ts';

const STORAGE_KEY = 'deskdash.timers';

export type TimerEntries = ReadonlyMap<string, TimerEntry>;

export interface TimerStore {
  /** The same object until something changes. */
  entries(): TimerEntries;
  subscribe(listener: () => void): () => void;
  /** Puts in what `change` makes of the entry; null takes it out (it is as new). */
  update(key: string, change: (entry: TimerEntry | undefined) => TimerEntry | null): void;
  /** Turns running timers whose end has passed into finished ones. */
  settle(now: number): void;
  /** The app goes off the screen: the time of the reminders stands; everything else goes on. */
  leave(now: number): void;
  /** It is on screen again, also just opened: they go on. */
  back(now: number): void;
  /** Takes out the timers of this dashboard whose widget is gone, or is of another kind now. */
  prune(dashboardId: string, widgets: readonly { id: string; kind: string }[]): Promise<void>;
  /** Starts the reminders of the dashboard on screen (by widget id) with their options now; those of others are quiet. */
  remind(dashboardId: string, plans: ReadonlyMap<string, ReminderPlan>, now: () => number): Promise<void>;
  clear(): void;
  /** When the saved ones have been read. */
  ready: Promise<void>;
}

export function createTimerStore(storage: TextStorage): TimerStore {
  let entries: TimerEntries = new Map();
  const listeners = new Set<() => void>();
  // One write after another, so an older state never lands over a newer one.
  let writing = Promise.resolve();
  let cleared = false;
  let away = false;

  const set = (next: TimerEntries, save = true) => {
    entries = next;
    listeners.forEach(listener => listener());
    if (!save) return;
    const text = JSON.stringify(Object.fromEntries(next));
    writing = writing
      .then(() => ready)
      .then(() => (next.size > 0 ? storage.setItem(STORAGE_KEY, text) : storage.removeItem(STORAGE_KEY)))
      .catch(error => console.warn('Could not save the timers:', error));
  };

  const reminders = (change: (entry: Reminder) => Reminder) => {
    const next = new Map([...entries].map(([key, entry]) => [key, entry.kind === 'reminder' ? change(entry) : entry] as const));
    if ([...next].some(([key, entry]) => entry !== entries.get(key))) set(next);
  };

  const ready = storage
    .getItem(STORAGE_KEY)
    .then(text => {
      const saved = JSON.parse(text ?? '{}') as unknown;
      if (cleared || typeof saved !== 'object' || saved === null) return;
      const usable = Object.entries(saved)
        .filter((item): item is [string, TimerEntry] => isTimerEntry(item[1]))
        .map(([key, entry]) => [key, entry.kind === 'reminder' ? savedReminder(entry) : entry] as const);
      // One started before the saved ones came stays as it is.
      if (usable.length > 0) set(new Map([...usable, ...entries]), entries.size > 0);
    })
    .catch(error => console.warn('Could not read the timers:', error));

  return {
    entries: () => entries,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(key, change) {
      const before = entries.get(key);
      const after = change(before);
      if (after === (before ?? null)) return;
      const next = new Map(entries);
      if (after) next.set(key, after);
      else next.delete(key);
      set(next);
    },
    settle(now) {
      const next = new Map([...entries].map(([key, entry]) => [key, settle(entry, now)] as const));
      if ([...next].some(([key, entry]) => entry !== entries.get(key))) set(next);
    },
    leave(now) {
      away = true;
      reminders(entry => leaveReminder(entry, now));
    },
    back(now) {
      away = false;
      reminders(entry => returnReminder(entry, now));
    },
    async prune(dashboardId, widgets) {
      await ready;
      const prefix = `${dashboardId}/`;
      const kinds = new Map(widgets.map(w => [prefix + w.id, w.kind]));
      const next = new Map([...entries].filter(([key, entry]) => !key.startsWith(prefix) || kinds.get(key) === entry.kind));
      if (next.size !== entries.size) set(next);
    },
    async remind(dashboardId, plans, now) {
      await ready;
      const prefix = `${dashboardId}/`;
      const next = new Map([...entries].map(([key, entry]) => [key, entry.kind === 'reminder' && !key.startsWith(prefix) ? quietReminder(entry) : entry] as const));
      for (const [id, plan] of plans) {
        const entry = next.get(prefix + id);
        const synced = syncReminder(entry?.kind === 'reminder' ? entry : undefined, plan, now());
        next.set(prefix + id, away ? leaveReminder(synced, now()) : synced);
      }
      if (next.size !== entries.size || [...next].some(([key, entry]) => entry !== entries.get(key))) set(next);
    },
    clear() {
      cleared = true;
      set(new Map());
    },
    ready,
  };
}
