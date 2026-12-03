import Constants from 'expo-constants';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { useServerUrl } from '@/hooks/use-server-url';
import { DeskClient, type ConnectionState } from '@/lib/protocol/client';

const DeskContext = createContext<DeskClient | null>(null);

/**
 * Keeps one {@link DeskClient} for the server address from the settings: connected while the app is in the
 * foreground, closed in the background, and connected again at once when the app comes back.
 */
export function DeskProvider({ children }: { children: ReactNode }) {
  const { serverUrl } = useServerUrl();
  const client = useMemo(
    () => (serverUrl ? new DeskClient({ url: serverUrl, device: deviceName() }) : null),
    [serverUrl],
  );

  useEffect(() => {
    if (!client) return;
    if (AppState.currentState !== 'background') client.start();

    // 'inactive' (iOS: control center, app switcher) is a short moment; only 'background' closes the connection.
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') client.start();
      else if (state === 'background') client.pause();
    });
    return () => {
      subscription.remove();
      client.pause();
    };
  }, [client]);

  return <DeskContext.Provider value={client}>{children}</DeskContext.Provider>;
}

/** The client of the current server, or null while no server address is set. */
export function useDeskClient(): DeskClient | null {
  return useContext(DeskContext);
}

export type DeskConnection = ConnectionState | { status: 'noServer' };

const NO_SERVER: DeskConnection = { status: 'noServer' };
const noop = () => () => {};

/** State of the connection to the server, for a status line or a banner. */
export function useConnection(): DeskConnection {
  const client = useDeskClient();
  return useSyncExternalStore(client?.onStateChange ?? noop, client?.getState ?? (() => NO_SERVER));
}

function deviceName(): string {
  return Constants.deviceName?.trim() || `${Platform.OS} phone`;
}
