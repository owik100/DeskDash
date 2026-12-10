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
  /** The paired device's id (GET /api/admin/devices). */
  deviceId: string;
  /** Its name from pairing. */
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
  /** With needsSetup: what the user does to make it work, one step each. */
  steps?: string[];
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

/** GET and PUT /api/admin/settings. */
export interface AdminSettings {
  /** The settings in use; PUT takes the same shape. */
  settings: SettingsValues;
  /** What the server listens on since it started. */
  running: RunningServer;
  /** The port differs from the one the server listens on: it applies after a restart. */
  restartRequired: boolean;
  /** Full path of settings.json. */
  file: string;
  /** What is wrong with settings.json; while set, the server keeps the settings it had and refuses to save. */
  fileError: string | null;
  /** Values in the settings that can't be used, with what is used instead. */
  problems: string[];
}

export interface SettingsValues {
  server: { port: number };
  /** "" turns the LibreHardwareMonitor web server off. */
  libreHardwareMonitor: { dataUrl: string };
  demand: { httpLeaseSeconds: number };
}

/**
 * Body of PUT /api/admin/settings from the Settings tab: every section is optional on the server. Demand (hidden for
 * now) is left out, so its saved value stays.
 */
export type SettingsChange = Omit<SettingsValues, 'demand'>;


export interface RunningServer {
  port: number;
  /** The address from --urls or ASPNETCORE_URLS (Visual Studio: launchSettings.json); while set, the port is not used. */
  addressOverride: string | null;
}
