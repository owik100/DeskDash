/**
 * Messages of the DeskDash protocol, version 2, as the server sends and expects them (camelCase JSON).
 * Mirror of the server: DeskDash.Server/Api/ApiModels.cs, Transports/SignalR/DeskMessages.cs and
 * DeskDash.Core/Dashboards/Dashboard.cs. Only types here: values that exist at run time live in client.ts.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** The status the server computes for a widget from its own levels (its config "warning" and "critical"). */
export type WidgetStatus = 'warning' | 'critical';

/**
 * Value of one key: { v: 91, w: { 'pc-monitoring/cpu': 'warning' }, stale: true }. "w" and "stale" are left out
 * when not set.
 */
export interface DataValue {
  /** The value; null when unavailable or not read yet. */
  v: JsonValue;
  /**
   * The widgets of this key at warning or critical, by "dashboardId/widgetId"; the server computes them from each
   * widget's levels. A widget left out is normal.
   */
  w?: Record<string, WidgetStatus>;
  /** True when the source stopped responding and the value is old. */
  stale?: boolean;
}

/** Client method "Data": the full state of new subscriptions, then only what changed. */
export interface DataMessage {
  /** Unix time in seconds. */
  ts: number;
  values: Record<string, DataValue>;
}

/**
 * The last minute of number keys just subscribed to (hub method "History", right after their values): one reading
 * a second from `from` (Unix seconds), null for a second without one. `ts` is the server's time when sent.
 */
export interface HistoryMessage {
  ts: number;
  keys: Record<string, { from: number; v: (number | null)[] }>;
}

/** Argument of the hub method "Hello", the first call of every connection. */
export interface HelloMessage {
  protocol: number;
  device: string;
  /**
   * The token from pairing, or the admin panel's viewer token (reads data, runs no action). Required: the server
   * refuses Hello without a valid one.
   */
  token: string | null;
  /** Left out for devices showing dashboards (phone, ESP32); "admin" for the admin panel (only for the server's log). */
  kind?: ClientKind;
  /** The app's version, e.g. "0.1.0", for the admin panel's device list. Left out by the panel. */
  app?: string;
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

/** A step of the PC's mouse (the hub's Mouse): px to the right and down; the wheel to the right and up, 120 for a notch. */
export type MouseStep = { do: 'move' | 'scroll'; x: number; y: number } | { do: 'press' | 'release'; button: MouseButton };
export type MouseButton = 'left' | 'middle' | 'right';

// GET /api/catalog

export type CapabilityState = 'available' | 'needsSetup' | 'unsupported';

export interface CatalogKey {
  key: string;
  type: 'number' | 'bool' | 'string' | 'object' | 'list';
  description: string;
  unit?: string;
  precision?: number;
  /** The key whose value is this number's upper bound, e.g. "ram.total" for "ram.used": a gauge fills up to it. */
  maxKey?: string;
  /** True when the value does not change while the server runs (ram.total): shown as a number, without a chart or levels. */
  constant?: boolean;
  /**
   * The action that sets the value, e.g. "audio.setVolume" for "audio.volume": a setting rather than a reading, so a
   * slider or a switch changes it, or a value shows it, without a ring, a chart or levels.
   */
  setBy?: string;
  /** The key of the list the value is chosen from, e.g. "audio.devices" for "audio.device" (a choice widget's list). */
  choicesKey?: string;
  cost: 'cheap' | 'onDemand';
  state: CapabilityState;
  reason?: string;
  /** With needsSetup: what the user does to make it work, one step each. */
  steps?: string[];
}

export interface CatalogAction {
  id: string;
  description: string;
  /** What "value" the action takes; left out when it takes none. */
  value?: { type: 'number' | 'bool' | 'string' | 'object'; min?: number; max?: number };
  /** "hold": the client must ask for holding the button. */
  confirm?: 'hold';
  state: CapabilityState;
  reason?: string;
  /** With needsSetup: what the user does to make it work, one step each. */
  steps?: string[];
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
  /**
   * How its widgets look: "basic" or "neon" (mobile/constants/widget-styles.ts). Left out by an older server; a style
   * the app does not know shows as Basic.
   */
  style?: string;
  /**
   * How much of the screen's height something covers at the bottom, in percent, 0–20 (lib/covered-bottom.ts), e.g. the
   * edge of a stand: nothing is drawn there. Left out: 0.
   */
  coveredBottom?: number;
  /**
   * Where the covered part starts and ends, in percent of the screen's width from the left; widgets beside it reach the
   * bottom. Left out: 0 and 100, the whole width.
   */
  coveredFrom?: number;
  coveredTo?: number;
  /** More covered places, as high as that one, e.g. the other foot of a stand; at most 3. */
  coveredAlso?: CoveredPlace[];
  /**
   * The top bar is away, so the pages get its room; a tap on the line at the top of the screen shows it over them for a
   * moment (components/hidden-bar.tsx). Left out: false.
   */
  hideTopBar?: boolean;
  /**
   * Mini widgets at the right of the top bar, before the buttons, at most 4, in order (kinds: "clock", "battery", "timer", and "dot", which is first when it is not named). The app hides a
   * kind it does not know. Left out or empty = none.
   */
  head?: HeadWidget[];
  pages: DashboardPage[];
}

/** A covered place at the bottom of the screen, in percent of its width from the left. */
export interface CoveredPlace {
  from: number;
  to: number;
}

export interface HeadWidget {
  /** What it shows, e.g. "clock" (mobile/lib/protocol/head-kinds.ts). */
  kind: string;
  /** Settings of the kind, e.g. a clock's `{ "format": "12h" }`. Kept as they are, unknown ones too. */
  config?: { [key: string]: JsonValue };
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

// POST /api/pair, GET /api/devices/me

/** Answer of POST /api/pair { code, name }: the token is given only here; the server keeps its hash. */
export interface PairResult {
  deviceId: string;
  name: string;
  token: string;
}

/** GET /api/devices/me: the paired device asking. */
export interface DeviceInfo {
  id: string;
  name: string;
  /** The dashboard set in the admin panel; left out when the device chooses. */
  dashboardId?: string;
  /** Whether it may answer the questions of the AI programs on the PC; left out by an older server. */
  answersAgents?: boolean;
  /** Whether it may allow what those programs want to do, such as a command; left out by an older server. */
  approvesAgents?: boolean;
  /** Whether it may move the PC's pointer and click; left out by an older server. */
  controlsMouse?: boolean;
}
