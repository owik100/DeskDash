/**
 * The widgets of the page on screen now, by "dashboardId/widgetId"; none while another screen (settings, pairing) is open.
 * The dashboard says so (app/index.tsx), the messages over the screens ask (components/timer-alerts.tsx). Tested in
 * on-screen.test.ts.
 */
import type { TimerEntry } from './entries.ts';

export type WidgetRefs = ReadonlySet<string>;

const NOTHING: WidgetRefs = new Set();

export function createOnScreen() {
  let refs = NOTHING;
  const listeners = new Set<() => void>();
  const set = (next: WidgetRefs) => {
    refs = next;
    listeners.forEach(listener => listener());
  };

  return {
    /** The same object until something changes. */
    refs: () => refs,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** These are on screen until the returned function is called, or others are. */
    show(next: Iterable<string>): () => void {
      const mine: WidgetRefs = new Set(next);
      set(mine);
      return () => {
        if (refs === mine) set(NOTHING);
      };
    },
  };
}

/**
 * Whether the widget itself says that its time is up, so no message covers the page it is on (user's decision
 * 2026-12-22): a timer and a pomodoro blink and have their buttons; Later and the big countdown of a reminder are only
 * in the message. The sound comes either way.
 */
export function saidByWidget(key: string, entry: TimerEntry, onScreen: WidgetRefs): boolean {
  return (entry.kind === 'timer' || entry.kind === 'pomodoro') && onScreen.has(key);
}
