import { useCallback, useEffect, useState } from 'react';

import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { useServerUrl } from '@/hooks/use-server-url';
import { useConnection, useDeskClient } from '@/lib/desk-provider';
import type { Dashboard, DashboardSummary, ErrorBody } from '@/lib/protocol/types';

const TIMEOUT_MS = 8000;

export type DashboardState =
  | { status: 'noServer' }
  | { status: 'loading' }
  | { status: 'ready'; dashboard: Dashboard }
  | { status: 'none' }
  | { status: 'error'; error: string };

/**
 * The dashboard to show, from GET /api/dashboards/{id}: the one chosen in Settings, or the server's first one
 * when none is chosen or the chosen one is gone. Fetched again when the server says DashboardsChanged (saved in the
 * admin panel or edited by hand) and after a reconnect; reload() fetches it on demand (pull to refresh).
 */
export function useDashboard(): { state: DashboardState; reload: () => Promise<void> } {
  const { serverUrl, loaded } = useServerUrl();
  const { dashboardId } = useDashboardChoice();
  const [state, setState] = useState<DashboardState>({ status: 'loading' });
  const client = useDeskClient();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!serverUrl) {
        setState({ status: loaded ? 'noServer' : 'loading' });
        return;
      }
      try {
        const headers = client?.authHeaders() ?? {};
        const list = await getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, headers, signal);
        const chosen = list.find(d => d.id === dashboardId) ?? list[0];
        if (!chosen) {
          setState({ status: 'none' });
          return;
        }
        const dashboard = await getJson<Dashboard>(`${serverUrl}/api/dashboards/${encodeURIComponent(chosen.id)}`, headers, signal);
        setState({ status: 'ready', dashboard });
      } catch (error) {
        if (signal?.aborted) return;
        setState({ status: 'error', error: error instanceof Error ? error.message : String(error) });
      }
    },
    [serverUrl, loaded, dashboardId, client],
  );

  useEffect(() => {
    const controller = new AbortController();
    setState(current => (current.status === 'ready' ? current : { status: 'loading' }));
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => client?.onDashboardsChanged(() => void load()), [client, load]);

  // The token comes with the connection: fetched again once connected, so a refusal before that doesn't stay.
  const connected = useConnection().status === 'connected';
  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);

  const reload = useCallback(() => load(), [load]);
  return { state, reload };
}

/**
 * The server's dashboards (GET /api/dashboards), for the choice in Settings; null while loading or unreachable.
 * Fetched again when the server says DashboardsChanged.
 */
export function useDashboardList(): DashboardSummary[] | null {
  const { serverUrl } = useServerUrl();
  const [list, setList] = useState<{ url: string; items: DashboardSummary[] } | null>(null);
  const [version, setVersion] = useState(0);
  const client = useDeskClient();
  useEffect(() => client?.onDashboardsChanged(() => setVersion(v => v + 1)), [client]);

  useEffect(() => {
    if (!serverUrl) return;
    const controller = new AbortController();
    getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, client?.authHeaders() ?? {}, controller.signal)
      .then(items => setList({ url: serverUrl, items }))
      .catch(() => {});
    return () => controller.abort();
  }, [serverUrl, version, client]);

  return list && list.url === serverUrl ? list.items : null;
}

async function getJson<T>(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(url, { signal: timeout.signal, headers });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as ErrorBody | null;
      throw new Error(body?.error ?? `HTTP ${response.status}`);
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
