import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { msToNextMinute, msToNextSecond } from '@/lib/clock-text';

/** The device's time, refreshed on every full minute (or second) and when the app comes back to the front. */
export function useNow(every: 'minute' | 'second'): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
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
    arm();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [every]);

  return now;
}
