import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const KEEP_SCREEN_ON_KEY = 'deskdash.keepScreenOn';
const FULL_SCREEN_KEY = 'deskdash.fullScreen';

interface ScreenSettings {
  /** Whether the screen stays on while a dashboard is shown; on unless turned off in Settings. */
  keepScreenOn: boolean;
  setKeepScreenOn: (on: boolean) => void;
  /** Whether a dashboard fills the screen, without the status and navigation bars; on unless turned off in Settings. */
  fullScreen: boolean;
  setFullScreen: (on: boolean) => void;
}

const ScreenSettingsContext = createContext<ScreenSettings>({
  keepScreenOn: true,
  setKeepScreenOn: () => {},
  fullScreen: true,
  setFullScreen: () => {},
});

/** One switch saved on the device: on unless "false" was saved. */
function useSavedSwitch(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then(value => {
        if (value === 'false') setOn(false);
      })
      .catch(err => console.warn(`Could not read ${key}:`, err));
  }, [key]);

  const save = useCallback(
    (value: boolean) => {
      setOn(value);
      AsyncStorage.setItem(key, String(value)).catch(err => console.warn(`Could not save ${key}:`, err));
    },
    [key],
  );

  return [on, save];
}

/** Keeps the Settings choices of the Screen section, "Keep the screen on" and "Full screen", saved on the device. */
export function ScreenSettingsProvider({ children }: { children: ReactNode }) {
  const [keepScreenOn, setKeepScreenOn] = useSavedSwitch(KEEP_SCREEN_ON_KEY);
  const [fullScreen, setFullScreen] = useSavedSwitch(FULL_SCREEN_KEY);

  const value = useMemo(
    () => ({ keepScreenOn, setKeepScreenOn, fullScreen, setFullScreen }),
    [keepScreenOn, setKeepScreenOn, fullScreen, setFullScreen],
  );
  return <ScreenSettingsContext.Provider value={value}>{children}</ScreenSettingsContext.Provider>;
}

export function useScreenSettings(): ScreenSettings {
  return useContext(ScreenSettingsContext);
}
