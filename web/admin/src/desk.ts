import { useEffect, useRef, useSyncExternalStore } from 'react';

import { DeskClient, type ConnectionState } from '@protocol/client';

/**
 * The panel's connection to /hubs/desk, the same client as the phone's: live values for previews and
 * DashboardsChanged. One for the whole page; it keeps reconnecting while the page is open.
 */
// kind 'admin': the server doesn't list the panel among connected devices.
export const desk = new DeskClient({ url: window.location.origin, device: 'Admin panel', kind: 'admin' });
desk.start();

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
