import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const CONNECTION_ALERT_KEY = 'deskdash.connectionAlert';

interface ConnectionAlert {
  /** Whether a red frame shows around the dashboard while the server is not reached; on unless turned off in Settings. */
  showFrame: boolean;
  setShowFrame: (on: boolean) => void;
}

const ConnectionAlertContext = createContext<ConnectionAlert>({
  showFrame: true,
  setShowFrame: () => {},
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

/** Keeps the "Red frame when the connection drops" choice of Settings: the frame around the dashboard while the PC is not reached. */
export function ConnectionAlertProvider({ children }: { children: ReactNode }) {
  const [showFrame, setShowFrame] = useSavedSwitch(CONNECTION_ALERT_KEY);
  const value = useMemo(() => ({ showFrame, setShowFrame }), [showFrame]);
  return <ConnectionAlertContext.Provider value={value}>{children}</ConnectionAlertContext.Provider>;
}

export function useConnectionAlert(): ConnectionAlert {
  return useContext(ConnectionAlertContext);
}