import { useCallback, useEffect, useState } from 'react';

import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { useServerUrl } from '@/hooks/use-server-url';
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
 * when none is chosen or the chosen one is gone. reload() fetches it again (the server picks up edited files
 * without a restart).
 */
export function useDashboard(): { state: DashboardState; reload: () => Promise<void> } {
  const { serverUrl, loaded } = useServerUrl();
  const { dashboardId } = useDashboardChoice();
  const [state, setState] = useState<DashboardState>({ status: 'loading' });

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!serverUrl) {
        setState({ status: loaded ? 'noServer' : 'loading' });
        return;
      }
      try {
        const list = await getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, signal);
        const chosen = list.find(d => d.id === dashboardId) ?? list[0];
        if (!chosen) {
          setState({ status: 'none' });
          return;
        }
        const dashboard = await getJson<Dashboard>(`${serverUrl}/api/dashboards/${encodeURIComponent(chosen.id)}`, signal);
        setState({ status: 'ready', dashboard });
      } catch (error) {
        if (signal?.aborted) return;
        setState({ status: 'error', error: error instanceof Error ? error.message : String(error) });
      }
    },
    [serverUrl, loaded, dashboardId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setState(current => (current.status === 'ready' ? current : { status: 'loading' }));
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const reload = useCallback(() => load(), [load]);
  return { state, reload };
}

/** The server's dashboards (GET /api/dashboards), for the choice in Settings; null while loading or unreachable. */
export function useDashboardList(): DashboardSummary[] | null {
  const { serverUrl } = useServerUrl();
  const [list, setList] = useState<{ url: string; items: DashboardSummary[] } | null>(null);

  useEffect(() => {
    if (!serverUrl) return;
    const controller = new AbortController();
    getJson<DashboardSummary[]>(`${serverUrl}/api/dashboards`, controller.signal)
      .then(items => setList({ url: serverUrl, items }))
      .catch(() => {});
    return () => controller.abort();
  }, [serverUrl]);

  return list && list.url === serverUrl ? list.items : null;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(url, { signal: timeout.signal });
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
