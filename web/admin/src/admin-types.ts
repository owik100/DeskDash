import type { CapabilityState } from '@protocol/types';

/**
 * Answers of the admin API, as the server sends them (camelCase JSON).
 * Mirror of DeskDash.Server/Api/Admin/AdminModels.cs.
 */

/** GET /api/admin/status. */
export interface AdminStatus {
  version: string;
  /** ISO time. */
  startedAt: string;
  uptimeSeconds: number;
  platform: string;
  elevated: boolean;
  dataFolder: string;
  /** e.g. "http://0.0.0.0:5267". */
  listening: string[];
  devices: ConnectedDevice[];
  features: FeatureStatus[];
  dashboards: { count: number; problems: DashboardProblem[] };
}

export interface ConnectedDevice {
  device: string;
  address?: string;
  /** ISO time. */
  connectedAt: string;
}

export interface FeatureStatus {
  /** e.g. "cpuTemperature". */
  feature: string;
  state: CapabilityState;
  reason?: string;
}

/** A dashboard file the server skips, with every problem found in it. */
export interface DashboardProblem {
  file: string;
  errors: string[];
}

/** GET /api/admin/dashboards. */
export interface AdminDashboards {
  dashboards: AdminDashboard[];
  problems: DashboardProblem[];
}

export interface AdminDashboard {
  id: string;
  name: string;
  profile: string;
  pages: number;
  file: string;
}
