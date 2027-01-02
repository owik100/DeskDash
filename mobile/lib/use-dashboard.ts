import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { SIMULATION } from '@/constants/simulation';
import { useDemo } from '@/hooks/use-app-start';
import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { usePairing } from '@/hooks/use-pairing';
import { useServerUrl } from '@/hooks/use-server-url';
import { browserServer } from '@/lib/demo/browser-server';
import { shownDashboard, type DashboardList } from '@/lib/dashboard-switch';
import { DEMO_DASHBOARD, DEMO_SUMMARY } from '@/lib/demo/demo-data';
import { useAuthHeaders, useConnection, useDeskClient } from '@/lib/desk-provider';
import type { Dashboard, DashboardSummary, DeviceInfo, ErrorBody } from '@/lib/protocol/types';
import { clearSavedDashboard, readSavedDashboard, saveDashboard } from '@/lib/saved-dashboard';

const TIMEOUT_MS = 8000;

export type DashboardState =
  | { status: 'noServer' }
  | { status: 'loading' }
  | { status: 'ready'; dashboard: Dashboard }
  | { status: 'none' }
  /** unreachable: no answer at all (PC off, DeskDash not running, another network, a new IP); else the server's error. */
  | { status: 'error'; error: string; unreachable: boolean };

/**
 * The dashboard to show, from GET /api/dashboards/{id}: the one set for this phone in the admin panel, else the one
 * chosen in Settings, else the server's first one (also when the chosen one is gone). Fetched again when the server
 * says DashboardsChanged (saved in the admin panel, edited by hand, or another one set for this phone) and after a
 * reconnect; reload() fetches it on demand (pull to refresh). In the demo: the demo dashboard.
 *
 * A paired device keeps the last one (lib/saved-dashboard.ts): it shows at once when the app opens, until the server
 * answers, and stays while the PC is off or out of reach. The connection dot says so; the PC's data has no values then.
 *
 * list: what there was to choose from when it was last fetched, for the button that changes it; null before that.
 */
export function useDashboard(): { state: DashboardState; list: DashboardList | null; reload: () => Promise<void> } {
  const { serverUrl, loaded } = useServerUrl();
  const { dashboardId } = useDashboardChoice();
  const { pairing, savePairing } = usePairing();
  const [state, setState] = useState<DashboardState>({ status: 'loading' });
  const [list, setList] = useState<DashboardList | null>(null);
  // The name the server knows this phone by: the admin panel can rename it (the server then says DashboardsChanged).
  const [serverName, setServerName] = useState<string>();
  const client = useDeskClient();
  const authHeaders = useAuthHeaders();
  const deviceId = pairing?.deviceId;
  const paired = pairing !== null;
  const demo = useDemo();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (demo && SIMULATION) {
        // The web simulation: the dashboard opened or saved last in the panel beside it.
        const dashboard = browserServer().phoneDashboard();
        setList(simulatedList());
        setState(dashboard ? { status: 'ready', dashboard } : { status: 'none' });
        return;
      }
      if (demo) {
        setState({ status: 'ready', dashboard: DEMO_DASHBOARD });
        setList(null);
        return;
      }
      if (!serverUrl) {
        setState({ status: loaded ? 'noServer' : 'loading' });
        setList(null);
        return;
      }
      try {
        const headers = authHeaders();
        const [items, me] = await Promise.all([
          getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, headers, signal),
          paired ? ownDevice(serverUrl, headers, signal) : Promise.resolve(undefined),
        ]);
        if (me?.name) setServerName(me.name);
        const all: DashboardList = { items, assigned: me?.dashboardId };
        setList(all);
        const chosen = shownDashboard(all, dashboardId);
        if (!chosen) {
          setState({ status: 'none' });
          if (deviceId) void clearSavedDashboard(AsyncStorage);
          return;
        }
        const dashboard = await getJson<Dashboard>(`${serverUrl}/api/dashboards/${encodeURIComponent(chosen.id)}`, headers, signal);
        setState({ status: 'ready', dashboard });
        if (deviceId) void saveDashboard(AsyncStorage, deviceId, dashboard);
      } catch (error) {
        if (signal?.aborted) return;
        const unreachable = !(error instanceof ServerError);
        const saved = unreachable && deviceId ? await readSavedDashboard(AsyncStorage, deviceId) : null;
        if (signal?.aborted) return;
        if (saved) {
          setState({ status: 'ready', dashboard: saved });
          return;
        }
        setState({ status: 'error', error: error instanceof Error ? error.message : String(error), unreachable });
      }
    },
    [demo, serverUrl, loaded, dashboardId, authHeaders, paired, deviceId],
  );

  // The saved one first: a PC that is off is only known after TIMEOUT_MS. Whatever the server said meanwhile stays.
  useEffect(() => {
    if (demo || !deviceId) return;
    let live = true;
    void readSavedDashboard(AsyncStorage, deviceId).then(saved => {
      if (live && saved) setState(current => (current.status === 'loading' ? { status: 'ready', dashboard: saved } : current));
    });
    return () => {
      live = false;
    };
  }, [demo, deviceId]);

  useEffect(() => {
    const controller = new AbortController();
    setState(current => (current.status === 'ready' ? current : { status: 'loading' }));
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => client?.onDashboardsChanged(() => void load()), [client, load]);

  // Renamed in the admin panel: kept with the pairing, so Settings shows the new name.
  useEffect(() => {
    if (pairing && serverName && serverName !== pairing.name) {
      savePairing({ ...pairing, name: serverName }).catch(err => console.warn('Could not save the new name:', err));
    }
  }, [serverName, pairing, savePairing]);

  // In the browser the token comes with the connection: fetched again once connected, so a refusal before that
  // doesn't stay.
  const connected = useConnection().status === 'connected';
  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);

  const reload = useCallback(() => load(), [load]);
  return { state, list, reload };
}

/**
 * The server's dashboards (GET /api/dashboards) and the one set for this phone in the admin panel, for the choice
 * in Settings; null while loading or unreachable. Fetched again when the server says DashboardsChanged.
 */
export function useDashboardList(): DashboardList | null {
  const { serverUrl } = useServerUrl();
  const { pairing } = usePairing();
  const authHeaders = useAuthHeaders();
  const [list, setList] = useState<(DashboardList & { url: string }) | null>(null);
  const [version, setVersion] = useState(0);
  const client = useDeskClient();
  const paired = pairing !== null;
  const demo = useDemo();
  useEffect(() => client?.onDashboardsChanged(() => setVersion(v => v + 1)), [client]);

  useEffect(() => {
    if (!serverUrl || demo) return;
    const controller = new AbortController();
    const headers = authHeaders();
    Promise.all([
      getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, headers, controller.signal),
      paired ? ownDevice(serverUrl, headers, controller.signal) : Promise.resolve(undefined),
    ])
      .then(([items, me]) => setList({ url: serverUrl, items, assigned: me?.dashboardId }))
      .catch(() => {});
    return () => controller.abort();
  }, [serverUrl, version, authHeaders, paired, demo]);

  if (demo && SIMULATION) return simulatedList();
  if (demo) return { items: [DEMO_SUMMARY] };
  return list && list.url === serverUrl ? { items: list.items, assigned: list.assigned } : null;
}

/** The web simulation's dashboards; the panel beside the phone decides which one it shows. */
function simulatedList(): DashboardList {
  const server = browserServer();
  return { items: server.dashboards().map(d => ({ id: d.id, name: d.name, profile: d.profile, pages: d.pages.length })), assigned: server.phoneDashboardId() };
}

/**
 * This phone as the server knows it (GET /api/devices/me): its name and the dashboard set for it in the admin panel;
 * undefined when not known.
 */
export async function ownDevice(serverUrl: string, headers: Record<string, string>, signal?: AbortSignal): Promise<DeviceInfo | undefined> {
  try {
    return await getJson<DeviceInfo>(`${serverUrl}/api/devices/me`, headers, signal);
  } catch {
    // An older server without this, or a passing problem: the phone's own choice applies.
    return undefined;
  }
}

/** The server answered, with an error: it is there, so the address and the network are fine. */
class ServerError extends Error {}

export async function getJson<T>(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(url, { signal: timeout.signal, headers });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as ErrorBody | null;
      throw new ServerError(body?.error ?? `HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (timeout.signal.aborted && !signal?.aborted) throw new Error(`No answer within ${TIMEOUT_MS / 1000} s`);
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
