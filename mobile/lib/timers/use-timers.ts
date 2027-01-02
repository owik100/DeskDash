import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { PreviewContext, useDashboardId, usePageLive } from '@/lib/dashboard-context';
import { notices, type NoticeAccess } from '@/lib/timers/notices-device';
import { createOnScreen, type WidgetRefs } from '@/lib/timers/on-screen';
import { createTimerStore, type TimerEntries } from '@/lib/timers/timer-store';
import type { TimerEntry } from '@/lib/timers/entries';
import { widgetRef } from '@/lib/widget-logic';

/** The stopwatches, timers, pomodoros and reminders of this device, for the whole app. */
export const timers = createTimerStore(AsyncStorage);

export function useTimerEntries(): TimerEntries {
  return useSyncExternalStore(timers.subscribe, timers.entries, timers.entries);
}

/** The widgets of the open page, while the dashboard is on screen. */
export const onScreen = createOnScreen();

export function useOnScreen(): WidgetRefs {
  return useSyncExternalStore(onScreen.subscribe, onScreen.refs, onScreen.refs);
}

/** The widgets of every page of the loaded dashboard, also while another screen is over it: their pages can be opened. */
export const onDashboard = createOnScreen();

export function useOnDashboard(): WidgetRefs {
  return useSyncExternalStore(onDashboard.subscribe, onDashboard.refs, onDashboard.refs);
}

const never = () => () => {};
const noAccess = () => undefined;

/** What Android lets the app say in the background; undefined where it can't (a browser), or until it is read. */
export function useNoticeAccess(): NoticeAccess | undefined {
  return useSyncExternalStore(notices?.subscribe ?? never, notices?.access ?? noAccess, noAccess);
}

/** A widget's own entry on the dashboard on screen, and how to change it. In the editor's preview: none, ever. */
export function useTimerEntry(
  widgetId: string,
): [TimerEntry | undefined, (change: (entry: TimerEntry | undefined) => TimerEntry | null) => void] {
  const preview = useContext(PreviewContext);
  const key = widgetRef(useDashboardId() ?? '', widgetId);
  const entry = useTimerEntries().get(key);
  const update = useCallback(
    (change: (entry: TimerEntry | undefined) => TimerEntry | null) => {
      if (!preview) timers.update(key, change);
    },
    [key, preview],
  );
  return [preview ? undefined : entry, update];
}

/**
 * The time for what is on screen, new every `every` ms while running, in step with `anchor` (a timer's end, a
 * stopwatch's start), so the digits change when they should. Only for drawing: nothing is counted with it, so it stands on
 * a page that waits.
 */
export function useTicker(running: boolean, every: number, anchor: number): number {
  const [now, setNow] = useState(() => Date.now());
  const live = usePageLive();

  useEffect(() => {
    if (!running || !live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      const at = Date.now();
      setNow(at);
      const since = (((at - anchor) % every) + every) % every;
      timer = setTimeout(tick, every - since + 1);
    };
    tick();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [running, every, anchor, live]);

  return now;
}
