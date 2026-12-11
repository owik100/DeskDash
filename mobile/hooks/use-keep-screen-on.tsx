import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const STORAGE_KEY = 'deskdash.keepScreenOn';

interface KeepScreenOnContextValue {
  /** Whether the screen stays on while a dashboard is shown; on unless turned off in Settings. */
  keepScreenOn: boolean;
  setKeepScreenOn: (on: boolean) => void;
}

const KeepScreenOnContext = createContext<KeepScreenOnContextValue>({
  keepScreenOn: true,
  setKeepScreenOn: () => {},
});

/** Keeps the Settings choice "Keep the screen on", saved on the device. */
export function KeepScreenOnProvider({ children }: { children: ReactNode }) {
  const [keepScreenOn, setState] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(value => {
        if (value === 'false') setState(false);
      })
      .catch(err => console.warn('Could not read the screen setting:', err));
  }, []);

  const setKeepScreenOn = useCallback((on: boolean) => {
    setState(on);
    AsyncStorage.setItem(STORAGE_KEY, String(on)).catch(err => console.warn('Could not save the screen setting:', err));
  }, []);

  const value = useMemo(() => ({ keepScreenOn, setKeepScreenOn }), [keepScreenOn, setKeepScreenOn]);
  return <KeepScreenOnContext.Provider value={value}>{children}</KeepScreenOnContext.Provider>;
}

export function useKeepScreenOn(): KeepScreenOnContextValue {
  return useContext(KeepScreenOnContext);
}
