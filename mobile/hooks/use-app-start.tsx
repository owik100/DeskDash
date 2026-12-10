import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { usePairing } from '@/hooks/use-pairing';

const ONBOARDED_KEY = 'deskdash.onboarded';

interface AppStartValue {
  /** False until the saved state is read: until then nothing decides between the introduction and the app. */
  loaded: boolean;
  /** The introduction was seen or skipped, or is not needed (a paired phone, the browser preview). */
  onboarded: boolean;
  finishOnboarding: () => void;
  /** The demo is on: made-up readings instead of a computer. Ends by itself when the device pairs. */
  demo: boolean;
  setDemo: (on: boolean) => void;
}

const AppStartContext = createContext<AppStartValue | null>(null);

/**
 * What the app shows first: the introduction on the very first start, then the start screen until the phone pairs,
 * or the demo when chosen there (also by a paired device, from the settings). The demo is not saved: a new start
 * begins where it would without it.
 */
export function AppStartProvider({ children }: { children: ReactNode }) {
  const { pairing, loaded: pairingLoaded } = usePairing();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [demoChosen, setDemoChosen] = useState(false);
  const paired = pairing !== null;
  const token = pairing?.token ?? null;
  const lastToken = useRef(token);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDED_KEY)
      .then(value => setSaved(value === '1'))
      .catch(error => {
        console.warn('Could not read the introduction state:', error);
        setSaved(false);
      });
  }, []);

  const finishOnboarding = useCallback(() => {
    setSaved(true);
    AsyncStorage.setItem(ONBOARDED_KEY, '1').catch(error => console.warn('Could not save the introduction state:', error));
  }, []);

  // A phone that pairs (or was paired before the introduction existed) never needs it, also after unpairing later.
  useEffect(() => {
    if (saved === false && paired) finishOnboarding();
  }, [saved, paired, finishOnboarding]);

  // A new pairing ends the demo: the real dashboards take its place.
  useEffect(() => {
    if (token && token !== lastToken.current) setDemoChosen(false);
    lastToken.current = token;
  }, [token]);

  const value = useMemo<AppStartValue>(
    () => ({
      loaded: saved !== null && pairingLoaded,
      onboarded: Platform.OS === 'web' || saved === true || paired,
      finishOnboarding,
      demo: demoChosen,
      setDemo: setDemoChosen,
    }),
    [saved, pairingLoaded, paired, finishOnboarding, demoChosen],
  );

  return <AppStartContext.Provider value={value}>{children}</AppStartContext.Provider>;
}

export function useAppStart(): AppStartValue {
  const value = useContext(AppStartContext);
  if (!value) throw new Error('useAppStart needs an AppStartProvider');
  return value;
}

/** True while the demo runs. */
export function useDemo(): boolean {
  return useAppStart().demo;
}
