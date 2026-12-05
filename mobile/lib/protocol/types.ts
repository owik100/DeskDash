/**
 * Messages of the DeskDash protocol, version 1, as the server sends and expects them (camelCase JSON).
 * Mirror of the server: DeskDash.Server/Api/ApiModels.cs, Transports/SignalR/DeskMessages.cs and
 * DeskDash.Core/Dashboards/Dashboard.cs. Only types here: values that exist at run time live in client.ts.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** Threshold status the server computes for a number. */
export type DataStatus = 'normal' | 'warning' | 'critical';

/** Value of one key: { v: 34.2, s: 'normal', stale: true }. "s" and "stale" are left out when not set. */
export interface DataValue {
  /** The value; null when unavailable or not read yet. */
  v: JsonValue;
  s?: DataStatus;
  /** True when the source stopped responding and the value is old. */
  stale?: boolean;
}

/** Client method "Data": the full state of new subscriptions, then only what changed. */
export interface DataMessage {
  /** Unix time in seconds. */
  ts: number;
  values: Record<string, DataValue>;
}

/** Argument of the hub method "Hello", the first call of every connection. */
export interface HelloMessage {
  protocol: number;
  device: string;
  /** Pairing token; not checked until pairing exists. */
  token: string | null;
  /** Left out for devices showing dashboards (phone, ESP32); "admin" for the admin panel, not listed as a device. */
  kind?: ClientKind;
}

export type ClientKind = 'device' | 'admin';

/** Result of "Hello". */
export interface WelcomeMessage {
  protocol: number;
  /** Server version, e.g. "1.0.0". */
  server: string;
}

export type ActionErrorCode = 'unknownAction' | 'invalidArguments' | 'unavailable' | 'failed' | 'internal';

/** Result of the hub method "Action" (and of POST /api/actions/{id}): { ok: true } or { ok: false, error, code }. */
export interface ActionResult {
  ok: boolean;
  error?: string;
  /** "notConnected" is the client's own: the call did not reach the server. */
  code?: ActionErrorCode | 'notConnected';
}

// GET /api/catalog

export type CapabilityState = 'available' | 'needsSetup' | 'unsupported';

export interface CatalogKey {
  key: string;
  type: 'number' | 'bool' | 'string' | 'object' | 'list';
  description: string;
  unit?: string;
  precision?: number;
  cost: 'cheap' | 'onDemand';
  state: CapabilityState;
  reason?: string;
  /** Left out when the key has none. */
  threshold?: Threshold;
}

/**
 * Levels the server computes "s" from, and how every widget of the key shows warning and critical. The colors are a
 * palette name ("rose") or #hex; left out: the theme's warning and critical colors.
 */
export interface Threshold {
  warning: number;
  critical: number;
  warningColor?: string;
  criticalColor?: string;
  /** Blink the widget: slowly at warning, faster at critical. */
  blink: boolean;
}

export interface CatalogAction {
  id: string;
  description: string;
  /** What "value" the action takes; left out when it takes none. */
  value?: { type: 'number' | 'bool' | 'string'; min?: number; max?: number };
  /** "hold": the client must ask for holding the button. */
  confirm?: 'hold';
  state: CapabilityState;
  reason?: string;
}

export interface Catalog {
  platform: string;
  keys: CatalogKey[];
  actions: CatalogAction[];
}

// GET /api/dashboards, GET /api/dashboards/{id}

export interface DashboardSummary {
  id: string;
  name: string;
  profile: string;
  /** Number of pages. */
  pages: number;
}

export interface Dashboard {
  id: string;
  name: string;
  /**
   * The screen it is made for: "phone-portrait" or "phone-landscape". The app shows it in that orientation, and
   * every page fills exactly one screen, without scrolling.
   */
  profile: string;
  /** The grid the screen is divided into, shared by all pages (4 × 8 in portrait, 8 × 4 in landscape). */
  columns: number;
  rows: number;
  pages: DashboardPage[];
}

export interface DashboardPage {
  id: string;
  name: string;
  widgets: DashboardWidget[];
}

export interface DashboardWidget {
  id: string;
  /** "gauge", "value", "slider"...; a kind the app does not know is shown as a placeholder. */
  kind: string;
  /** On the card; empty or left out: no title (the value gets the room). */
  title?: string;
  /** Slot to data key or action id: { value: 'audio.volume', set: 'audio.setVolume' }. */
  bind: Record<string, string>;
  /** Left out: the app places the widget in the next free cell. */
  position?: WidgetPosition;
  /** Settings of the widget kind, e.g. { accent: '#2dd4bf', step: 5 }. */
  config?: { [key: string]: JsonValue };
}

export interface WidgetPosition {
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
}

/** Body of a failed request that is not an action, e.g. 404: { error: "No dashboard with id 'x'." }. */
export interface ErrorBody {
  error: string;
}
