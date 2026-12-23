/**
 * The widgets of the page on screen now, by "dashboardId/widgetId" (none while another screen, settings or pairing, is
 * open), and in the same way those of the whole dashboard, whose pages can be opened. The dashboard says so
 * (app/index.tsx), the messages over the screens ask (components/timer-alerts.tsx). Tested in on-screen.test.ts.
 */
import type { TimerEntry } from './entries.ts';

export type WidgetRefs = ReadonlySet<string>;

const NOTHING: WidgetRefs = new Set();

export function createOnScreen() {
  let refs = NOTHING;
  let opener: ((key: string) => void) | undefined;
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
    /** These are there until the returned function is called, or others are; `open` opens the page of one of them. */
    show(next: Iterable<string>, open?: (key: string) => void): () => void {
      const mine: WidgetRefs = new Set(next);
      opener = open;
      set(mine);
      return () => {
        if (refs !== mine) return;
        opener = undefined;
        set(NOTHING);
      };
    },
    /** Opens the page with this widget; nothing when it is not among them. */
    open(key: string) {
      if (refs.has(key)) opener?.(key);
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
