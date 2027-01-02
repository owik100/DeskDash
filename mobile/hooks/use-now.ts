import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { msToNextMinute, msToNextSecond } from '@/lib/clock-text';
import { usePageLive } from '@/lib/dashboard-context';

/** The device's time, refreshed on every full minute (or second) and when the app comes back to the front. Stands on a page that waits. */
export function useNow(every: 'minute' | 'second'): Date {
  const [now, setNow] = useState(() => new Date());
  const live = usePageLive();

  useEffect(() => {
    if (!live) return;
    const unit = every === 'second' ? 1000 : 60_000;
    const wait = every === 'second' ? msToNextSecond : msToNextMinute;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(tick, wait(new Date()));
    };
    const tick = () => {
      setNow(new Date());
      arm();
    };
    // It may have waited since it was last right.
    setNow(old => (Math.floor(old.getTime() / unit) === Math.floor(Date.now() / unit) ? old : new Date()));
    arm();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [every, live]);

  return now;
}
