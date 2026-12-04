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
  /** Every key with a threshold; a key left out has none. */
  thresholds: Record<string, Threshold>;
  demand: { httpLeaseSeconds: number };
}

/**
 * Body of PUT /api/admin/settings from the Settings tab: every section is optional on the server. Thresholds (edited
 * with the widgets) and demand (hidden for now) are left out, so their saved values stay.
 */
export type SettingsChange = Omit<SettingsValues, 'demand' | 'thresholds'>;

/** At or above warning a value shows as a warning on the phone, at or above critical as critical. */
export interface Threshold {
  warning: number;
  critical: number;
}

export interface RunningServer {
  port: number;
  /** The address from --urls or ASPNETCORE_URLS (Visual Studio: launchSettings.json); while set, the port is not used. */
  addressOverride: string | null;
}
