import { useEffect, useRef, useSyncExternalStore } from 'react';

import { DeskClient, type ConnectionState } from '@protocol/client';

import { edition } from '@edition';

import { adminFetch } from './api';

/**
 * The panel's connection to /hubs/desk, the same client as the phone's: live values for previews and
 * DashboardsChanged. One for the whole page; it keeps reconnecting while the page is open.
 */
// The viewer token, from the admin API (this computer only): reads data, runs no action, and the panel is not listed
// among connected devices. Asked again at every connection, because the server makes a new one when it restarts.
export const desk = new DeskClient({
  url: window.location.origin,
  device: 'Admin panel',
  kind: 'admin',
  token: () => viewerToken(),
  createHub: edition.createHub,
});
desk.start();

/** The token the panel and the editor's "Real" preview connect with. */
export async function viewerToken(): Promise<string> {
  return (await adminFetch<{ token: string }>('/api/admin/viewer-token', { method: 'POST' })).token;
}

export function useConnection(): ConnectionState {
  return useSyncExternalStore(desk.onStateChange, desk.getState);
}

/** Calls the callback when the server says DashboardsChanged, and after a reconnect. */
export function useDashboardsChanged(callback: () => void): void {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => desk.onDashboardsChanged(() => latest.current()), []);
}
