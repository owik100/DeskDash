import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { SIMULATION } from '@/constants/simulation';
import { usePairing } from '@/hooks/use-pairing';

interface AppStartValue {
  /** False until the pairing is read: until then nothing decides between the start screen and the dashboards. */
  loaded: boolean;
  /** The demo is on: made-up readings instead of a computer. Ends by itself when the device pairs. */
  demo: boolean;
  setDemo: (on: boolean) => void;
}

const AppStartContext = createContext<AppStartValue | null>(null);

/**
 * What the app shows first: the start screen until the device pairs, or the demo when chosen there (also by a paired
 * device). The demo is not saved: a new start begins where it would without it.
 */
export function AppStartProvider({ children }: { children: ReactNode }) {
  const { pairing, loaded } = usePairing();
  // The web simulation is the demo, from the start and to the end.
  const [demo, setDemo] = useState(SIMULATION);
  const token = pairing?.token ?? null;
  const lastToken = useRef(token);

  // A new pairing ends the demo: the real dashboards take its place.
  useEffect(() => {
    if (token && token !== lastToken.current) setDemo(false);
    lastToken.current = token;
  }, [token]);

  const value = useMemo<AppStartValue>(() => ({ loaded, demo, setDemo: SIMULATION ? keepDemo : setDemo }), [loaded, demo]);

  return <AppStartContext.Provider value={value}>{children}</AppStartContext.Provider>;
}

const keepDemo = () => {};

export function useAppStart(): AppStartValue {
  const value = useContext(AppStartContext);
  if (!value) throw new Error('useAppStart needs an AppStartProvider');
  return value;
}

/** True while the demo runs. */
export function useDemo(): boolean {
  return useAppStart().demo;
}
