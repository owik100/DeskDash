import { useCallback, useEffect, useState } from 'react';

import { useDashboardId, usePageLive } from '@/lib/dashboard-context';
import type { DashboardWidget } from '@/lib/protocol/types';
import { optionString } from '@/lib/protocol/widget-kinds';
import { nextWith } from '@/lib/rotation';

/** What each widget showed last (dashboard/widget → data key), so it is still there after a look at another page. */
const lastShown = new Map<string, string>();

/**
 * Which of the widget's keys it shows now, and the way to the next. With its option "rotate" it also changes by itself,
 * past those that have nothing, and only while its page is on screen; the time counts again from every change, by a tap too.
 * @param has Whether each key has something to show.
 */
export function useRotation(widget: DashboardWidget, keys: readonly string[], has: readonly boolean[]): { index: number; showNext: () => void } {
  const memory = `${useDashboardId()}/${widget.id}`;
  const [picked, setPicked] = useState(() => lastShown.get(memory));
  const index = Math.max(0, keys.indexOf(picked ?? ''));
  const key: string | undefined = keys[index];
  const show = useCallback(
    (next: string) => {
      lastShown.set(memory, next);
      setPicked(next);
    },
    [memory],
  );

  const seconds = Number(optionString(widget, 'rotate')) || 0;
  const following: string | undefined = keys[nextWith(has, index)];
  const live = usePageLive();
  useEffect(() => {
    if (!live || seconds === 0 || following === undefined || following === key) return;
    const timer = setTimeout(() => show(following), seconds * 1000);
    return () => clearTimeout(timer);
  }, [live, seconds, key, following, show]);

  return { index, showNext: () => show(keys[(index + 1) % keys.length]) };
}
