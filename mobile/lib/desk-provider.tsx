import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { BROWSER_CLIENT } from '@/constants/browser-client';
import { SIMULATION } from '@/constants/simulation';
import { useDemo } from '@/hooks/use-app-start';
import { usePairing } from '@/hooks/use-pairing';
import { browserServer } from '@/lib/demo/browser-server';
import { DEMO_URL } from '@/lib/demo/demo-data';
import { DemoHub } from '@/lib/demo/demo-hub';
import { useServerUrl } from '@/hooks/use-server-url';
import { isBrowserAccessOff } from '@/lib/browser';
import { DeskClient, type ConnectionState } from '@/lib/protocol/client';
import { changedCertificate, isNotPaired, needsNewPairing } from '@/lib/protocol/pair';
import { tls } from '@/modules/deskdash-tls';

/** The app's version (app.json), sent in Hello for the admin panel's device list. */
const APP_VERSION = Constants.expoConfig?.version;

const DeskContext = createContext<DeskClient | null>(null);

/**
 * Keeps one {@link DeskClient} for the server address from the settings and the phone's token from pairing:
 * connected while the app is in the foreground, closed in the background, and connected again at once when the app
 * comes back. A phone that is not paired gets no client: the server would refuse it. In the demo the client talks
 * to a made-up server in the app (lib/demo). Nor does a pairing from before DeskDash encrypted the connection: it has
 * to pair again (useConnection says so).
 */
export function DeskProvider({ children }: { children: ReactNode }) {
  const { serverUrl } = useServerUrl();
  const { pairing, loaded } = usePairing();
  const token = pairing && (BROWSER_CLIENT || !needsNewPairing(pairing, __DEV__)) ? pairing.token : null;
  // The browser's token is in its cookie, so the device id is what tells a new pairing from the old one: pairing again
  // after being removed needs a new client, since the old one stopped at the server's refusal.
  const browserDevice = BROWSER_CLIENT ? (pairing?.deviceId ?? null) : null;
  const demo = useDemo();
  const client = useMemo(() => {
    if (demo) return new DeskClient({ url: DEMO_URL, device: deviceName(), app: APP_VERSION, token: () => 'demo', createHub: () => new DemoHub(SIMULATION ? { server: browserServer() } : {}) });
    if (!serverUrl || !loaded) return null;
    if (BROWSER_CLIENT) {
      return browserDevice !== null
        ? new DeskClient({ url: serverUrl, device: deviceName(), app: APP_VERSION, retryRefusal: isBrowserAccessOff })
        : null;
    }

    const source = tokenSource(serverUrl, token);
    return source ? new DeskClient({ url: serverUrl, device: deviceName(), app: APP_VERSION, token: source }) : null;
  }, [demo, serverUrl, loaded, token, browserDevice]);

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

/** The client of the current server, or null while no server address is set or the phone is not paired. */
export function useDeskClient(): DeskClient | null {
  return useContext(DeskContext);
}

export type DeskConnection =
  | ConnectionState
  | { status: 'noServer' }
  | { status: 'notPaired' }
  /**
   * The pairing can't be used any more. encryption: it was made before DeskDash encrypted the connection;
   * certificate: the computer has a new certificate (Settings → New certificate there), which unpaired every device.
   */
  | { status: 'pairAgain'; reason: 'encryption' | 'certificate' };

const NO_SERVER: DeskConnection = { status: 'noServer' };
const NOT_PAIRED: DeskConnection = { status: 'notPaired' };
const PAIR_AGAIN_ENCRYPTION: DeskConnection = { status: 'pairAgain', reason: 'encryption' };
const PAIR_AGAIN_CERTIFICATE: DeskConnection = { status: 'pairAgain', reason: 'certificate' };
const noop = () => () => {};

/** State of the connection to the server, for a status line or a banner. */
export function useConnection(): DeskConnection {
  const client = useDeskClient();
  const { serverUrl } = useServerUrl();
  const { pairing, loaded } = usePairing();
  const demo = useDemo();
  let none: DeskConnection = NO_SERVER;
  if (loaded && !demo) {
    if (BROWSER_CLIENT) {
      if (!pairing) none = NOT_PAIRED;
    } else if (Platform.OS !== 'web' && (!pairing || needsNewPairing(pairing, __DEV__))) {
      none = pairing ? PAIR_AGAIN_ENCRYPTION : NOT_PAIRED;
    }
  }

  const state = useSyncExternalStore(client?.onStateChange ?? noop, client?.getState ?? (() => none));
  // A refused certificate shows as a connection that keeps failing (and trying again): the pinning says whether it
  // was the computer's new one.
  const failing = state.status === 'waiting' || (state.status === 'connecting' && state.retry);
  if (failing && !demo && tls && changedCertificate(serverUrl, pairing?.fingerprint, (host, port) => tls!.rejectedFingerprint(host, port))) {
    return PAIR_AGAIN_CERTIFICATE;
  }
  return state;
}

/** What a widget without its first data waits for: the PC getting it (also while the app connects at the start), or the PC itself. */
export function useWaitingFor(): 'data' | 'pc' {
  const connection = useConnection();
  return connection.status === 'connected' || (connection.status === 'connecting' && !connection.retry) ? 'data' : 'pc';
}

/** Shown when it is the PC. */
export const WAITING_FOR_PC = 'Waiting for the PC';

/**
 * True when the phone has to pair before anything works: it never paired, or the server refused its token (it was
 * removed in the admin panel, or this is another computer).
 */
export function useNeedsPairing(): boolean {
  const connection = useConnection();
  return (
    connection.status === 'notPaired' ||
    connection.status === 'pairAgain' ||
    (connection.status === 'refused' && isNotPaired(connection.error))
  );
}

/**
 * Headers for HTTP requests to the server: the phone's token from pairing, or in the browser the viewer token of
 * the current connection.
 */
export function useAuthHeaders(): () => Record<string, string> {
  const client = useDeskClient();
  const { pairing } = usePairing();
  const token = pairing?.token;
  return useCallback(
    () => (BROWSER_CLIENT ? {} : token ? { Authorization: `Bearer ${token}` } : (client?.authHeaders() ?? {})),
    [token, client],
  );
}

/**
 * Where Hello's token comes from. On the phone: its token from pairing (none: no connection). In the browser the
 * app is the admin panel's "Real" preview, served from the server on this computer only (/preview): it asks the
 * admin API for the viewer token, which reads data and runs no action.
 */
function tokenSource(serverUrl: string, token: string | null): (() => Promise<string | null>) | undefined {
  if (BROWSER_CLIENT) return undefined;
  if (Platform.OS !== 'web') return token ? async () => token : undefined;
  return async () => {
    const response = await fetch(`${serverUrl}/api/admin/viewer-token`, { method: 'POST', headers: { 'X-DeskDash-Admin': '1' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return ((await response.json()) as { token: string }).token;
  };
}

/** The phone's name for pairing and the server's log, e.g. "Pixel 7". */
export function deviceName(): string {
  return Constants.deviceName?.trim() || `${Platform.OS} phone`;
}
