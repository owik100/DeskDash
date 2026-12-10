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
    () => (serverUrl ? new DeskClient({ url: serverUrl, device: deviceName(), token: tokenSource(serverUrl) }) : null),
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

/**
 * Where Hello's token comes from. In the browser the app is the admin panel's "Real" preview, served from the server on
 * this computer only (/preview): it asks the admin API for the viewer token, which reads data and runs no action.
 * On the phone: nothing yet, so the server refuses it until the phone can pair (phase 4, step 4).
 */
function tokenSource(serverUrl: string): (() => Promise<string | null>) | undefined {
  if (Platform.OS !== 'web') return undefined;
  return async () => {
    const response = await fetch(`${serverUrl}/api/admin/viewer-token`, { method: 'POST', headers: { 'X-DeskDash-Admin': '1' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return ((await response.json()) as { token: string }).token;
  };
}

function deviceName(): string {
  return Constants.deviceName?.trim() || `${Platform.OS} phone`;
}
