import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const STORAGE_KEY = 'deskdash.dashboardId';

interface DashboardChoiceContextValue {
  /** Id of the dashboard chosen on this device (above the dashboard or in Settings); '' shows the server's first one. */
  dashboardId: string;
  setDashboardId: (id: string) => void;
}

const DashboardChoiceContext = createContext<DashboardChoiceContextValue>({
  dashboardId: '',
  setDashboardId: () => {},
});

/** Keeps the dashboard chosen on this device, saved on it. */
export function DashboardChoiceProvider({ children }: { children: ReactNode }) {
  const [dashboardId, setDashboardIdState] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(value => setDashboardIdState(value ?? ''))
      .catch(err => console.warn('Could not read the dashboard choice:', err));
  }, []);

  const setDashboardId = useCallback((id: string) => {
    setDashboardIdState(id);
    AsyncStorage.setItem(STORAGE_KEY, id).catch(err => console.warn('Could not save the dashboard choice:', err));
  }, []);

  const value = useMemo(() => ({ dashboardId, setDashboardId }), [dashboardId, setDashboardId]);
  return <DashboardChoiceContext.Provider value={value}>{children}</DashboardChoiceContext.Provider>;
}

export function useDashboardChoice(): DashboardChoiceContextValue {
  return useContext(DashboardChoiceContext);
}
