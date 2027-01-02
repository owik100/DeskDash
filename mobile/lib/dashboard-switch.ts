import type { DashboardSummary } from './protocol/types';

/** The server's dashboards and the one set for this device in the admin panel (Devices). */
export interface DashboardList {
  items: DashboardSummary[];
  assigned?: string;
}

/**
 * The dashboard a device shows: the one set for it in the admin panel, else the one chosen on it, else the server's
 * first (also when the chosen one is gone).
 */
export function shownDashboard({ items, assigned }: DashboardList, chosen: string): DashboardSummary | undefined {
  return assignedDashboard({ items, assigned }) ?? items.find(d => d.id === chosen) ?? items[0];
}

/** The one the admin panel set for this device, while it exists. */
export function assignedDashboard({ items, assigned }: DashboardList): DashboardSummary | undefined {
  return assigned ? items.find(d => d.id === assigned) : undefined;
}

export interface DashboardSwitch {
  items: { id: string; label: string; detail: string }[];
  current?: string;
  /** Why the device cannot change it now; the list is then only to look at. */
  locked?: string;
}

/** The list the button at the top opens; null (no button) while there is nothing to choose from. */
export function dashboardSwitch(list: DashboardList | null, chosen: string, connected: boolean): DashboardSwitch | null {
  if (!list || list.items.length < 2) return null;
  const locked = assignedDashboard(list)
    ? LOCKED_BY_PC
    : connected
      ? undefined
      : 'The PC is not connected now. You can change the dashboard when it is back.';
  return {
    items: list.items.map(d => ({ id: d.id, label: d.name, detail: dashboardDetail(d) })),
    current: shownDashboard(list, chosen)?.id,
    ...(locked ? { locked } : {}),
  };
}

export const LOCKED_BY_PC =
  'The PC decides which dashboard this device shows. To change it, open the admin panel on the PC and go to Devices. “Chosen on the device” there lets you choose here.';

/** "1 page", "3 pages, sideways": the screen turns with a sideways one. */
function dashboardDetail({ pages, profile }: DashboardSummary): string {
  return `${pages} ${pages === 1 ? 'page' : 'pages'}${profile === 'phone-landscape' ? ', sideways' : ''}`;
}
