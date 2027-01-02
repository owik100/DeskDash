import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useTheme } from '@/hooks/use-theme-preference';
import { useDashboardId } from '@/lib/dashboard-context';
import type { DashboardWidget, DataValue, JsonValue } from '@/lib/protocol/types';
import { useAction } from '@/lib/use-action';
import { REPEAT_AFTER_MS, REPEAT_EVERY_MS, serverStatus, statusLook, widgetBlinks, type StatusLook } from '@/lib/widget-logic';

const ERROR_SHOWN_MS = 4000;

/**
 * Runs the widget's action (its bind.set) and keeps the last error for a few seconds, for a line on the card.
 * run() resolves to true when the server did it.
 */
export function useWidgetAction(id: string | undefined): {
  run: (value?: JsonValue) => Promise<boolean>;
  error: string | null;
} {
  const action = useAction(id ?? '');
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const run = useCallback(
    async (value?: JsonValue) => {
      if (!id) return false;
      const result = await action(value);
      clearTimeout(timer.current);
      if (result.ok) {
        setError(null);
      } else {
        setError(result.error ?? 'Failed');
        timer.current = setTimeout(() => setError(null), ERROR_SHOWN_MS);
      }
      return result.ok;
    },
    [action, id],
  );

  return { run, error };
}

/**
 * Shows a value the user just chose before the server confirms it, so a toggle or a select reacts at once.
 * The chosen value is shown until the server sends the same one, or `holdMs` passes (then the server's wins:
 * the action did not take effect). hold(value) starts it, release() goes back to the server's value now.
 */
export function useOptimistic<T>(
  server: T,
  holdMs: number,
): { shown: T; pending: boolean; hold: (value: T) => void; release: () => void } {
  const [local, setLocal] = useState<{ value: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  // The server caught up: forget the local value, so a later change from the PC shows at once.
  // (State set during render, before anything is drawn: React re-renders right away.)
  if (local && Object.is(local.value, server)) setLocal(null);

  const hold = useCallback(
    (value: T) => {
      setLocal({ value });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setLocal(null), holdMs);
    },
    [holdMs],
  );
  const release = useCallback(() => {
    clearTimeout(timer.current);
    setLocal(null);
  }, []);

  const pending = local !== null && !Object.is(local.value, server);
  return { shown: pending ? local.value : server, pending, hold, release };
}

/**
 * How the widget shows its status: the server computes it from the widget's own levels and sends it with the
 * value; the widget only shows it (theme colors, blinking unless its "blink" option is off).
 */
export function useStatusLook(value: DataValue | undefined, widget: DashboardWidget, accent: string): StatusLook {
  const theme = useTheme();
  const dashboardId = useDashboardId();
  return statusLook(value, accent, theme, serverStatus(value, dashboardId, widget.id), widgetBlinks(widget));
}

/**
 * For a − or + button: a tap is one step, and held down it goes on by itself. The step of a tap comes when the finger lifts,
 * so a swipe that begins on the button changes the page and not the number; once it repeats, it keeps the touch.
 * onEnd: after a tap's step, and when a held button is let go.
 */
export function useHoldToRepeat(onStep: () => void, onEnd?: () => void) {
  const latest = useRef({ onStep, onEnd });
  useLayoutEffect(() => {
    latest.current = { onStep, onEnd };
  });
  const timers = useRef<{ after?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const held = useRef(false);
  const [repeating, setRepeating] = useState(false);

  const stop = () => {
    clearTimeout(timers.current.after);
    clearInterval(timers.current.every);
    timers.current = {};
  };
  useEffect(() => stop, []);

  return {
    cancelable: !repeating,
    onPressIn: () => {
      stop();
      held.current = false;
      timers.current.after = setTimeout(() => {
        held.current = true;
        setRepeating(true);
        latest.current.onStep();
        timers.current.every = setInterval(() => latest.current.onStep(), REPEAT_EVERY_MS);
      }, REPEAT_AFTER_MS);
    },
    onPressOut: () => {
      stop();
      setRepeating(false);
      if (held.current) latest.current.onEnd?.();
    },
    // Before or after onPressOut; not when the touch was taken by a swipe.
    onPress: () => {
      stop();
      if (held.current) return;
      latest.current.onStep();
      latest.current.onEnd?.();
    },
  };
}
