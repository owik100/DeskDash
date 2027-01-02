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
  /** As the server reports them, e.g. "http://0.0.0.0:5267" (every network card). */
  listening: string[];
  /** For a browser on this computer, e.g. "http://localhost:5267". */
  local: string[];
  /** For devices in the same network (Wi-Fi), e.g. "http://192.168.0.102:5267"; empty when this computer only. */
  network: string[];
  devices: ConnectedDevice[];
  features: FeatureStatus[];
  dashboards: { count: number; problems: DashboardProblem[] };
  usb: UsbStatus;
  /** The newest protocol version the server speaks. */
  protocol: number;
  /** The oldest protocol version the server still takes from an app. */
  minProtocol: number;
  encryption: Encryption;
}

/** The phones' connection: HTTPS with the server's own certificate, which pairing pins. */
export interface Encryption {
  /** SHA-256 of the certificate, 64 lowercase hex characters. */
  fingerprint: string;
  /** Its first characters for people to read, e.g. "AB12 CD34 EF56". */
  checkCode: string;
  /** The HTTPS port phones connect to; null when --urls gives no https address. */
  securePort: number | null;
  /** Development lets phones connect unencrypted too (Server:DevHttp). */
  devHttp: boolean;
}

/** Phones on a USB cable (Settings → Phones on USB). */
export interface UsbStatus {
  state: 'off' | 'noAdb' | 'starting' | 'watching' | 'error';
  /** The port the server listens on, which phones on a cable reach at localhost. */
  port: number;
  /** The adb program found, or null. */
  adb: string | null;
  /** Why it does not watch (no adb, an error), or null. */
  message: string | null;
  devices: UsbDevice[];
  /** What to type by hand while it is off: "adb reverse tcp:5267 tcp:5267". */
  manualCommand: string;
}

export interface UsbDevice {
  serial: string;
  /** As adb says: "device" (ready), "unauthorized" (allow USB debugging on the phone), "offline"... */
  state: string;
  /** The phone reaches the server at localhost. */
  forwarded: boolean;
  error: string | null;
}

export interface ConnectedDevice {
  /** The paired device's id (GET /api/admin/devices). */
  deviceId: string;
  /** Its name from pairing. */
  device: string;
  address?: string;
  /** ISO time. */
  connectedAt: string;
  /** Its app's version, when the app gives it. */
  app?: string;
  /** The protocol version of its connection. */
  protocol: number;
}

/** A paired device (GET /api/admin/devices); the token stays on the device. */
export interface AdminDevice {
  id: string;
  name: string;
  /** Set in the panel; left out when the device chooses its own dashboard. */
  dashboardId?: string;
  /** ISO time. */
  pairedAt: string;
  connected: boolean;
  /** Its IP address while connected. */
  address?: string;
  /** Its app's version while connected, when the app gives it. */
  app?: string;
  /** The protocol version of its connection, while connected. */
  protocol?: number;
  /** "browser" for a browser session; absent (or "app") for a native app. */
  kind?: 'app' | 'browser';
  /** Whether it may open apps, press keyboard shortcuts and control OBS on this PC: at first yes for an app, no for a browser. */
  strongActions: boolean;
  /** Whether it may answer the questions of the AI programs on this PC: no until turned on. */
  answersAgents: boolean;
  /** Whether it may allow what those programs want to do, such as a command: no until turned on. */
  approvesAgents: boolean;
  /** Whether it may move the pointer of this PC and click: no until turned on. */
  controlsMouse: boolean;
}

export interface AdminDevices {
  devices: AdminDevice[];
  /** Full path of devices.json. */
  file: string;
  /** Why devices.json can't be read; no device is paired while it is set. */
  fileError?: string;
}

/** POST /api/admin/pairing: the one-time codes and the addresses phones and browsers reach the server at. */
export interface PairingCode {
  /** The long code for the QR link: base32, 26 characters. */
  code: string;
  /** The 12 characters to type by hand (no 0/O, 1/I or L), e.g. "K7QM4XPA9TRD". */
  manualCode: string;
  /** ISO time. */
  expiresAt: string;
  /** e.g. ["https://192.168.0.5:5268"]; empty when the server listens on this computer only. */
  addresses: string[];
  /** Where a device on a USB cable reaches the server, e.g. "https://localhost:5268". */
  usbAddress: string;
  /** The certificate's SHA-256, which the phone pins. */
  fingerprint: string;
  /** Its first characters for people to read, e.g. "AB12 CD34 EF56". */
  checkCode: string;
  /** Development only: the plain HTTP port the app in Expo Go connects to; absent otherwise. */
  devPort?: number;
  /** Browser access is on in Settings: the same code can pair a browser too. */
  browserEnabled: boolean;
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
  /** The folder the dashboards' files are in. */
  folder: string;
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
  /** port: plain HTTP for this computer only (the panel); securePort: HTTPS for phones in the network. */
  server: { port: number; securePort: number };
  /**
   * dataUrl "" turns the LibreHardwareMonitor web server off; cpuFan is the motherboard fan cpu.fan reads (its id in the
   * app; "" takes only one named "CPU").
   */
  libreHardwareMonitor: { dataUrl: string; cpuFan: string };
  demand: { httpLeaseSeconds: number };
  /** Phones on a USB cable set up automatically (adb reverse); adbPath "" finds adb. */
  usb: { autoForward: boolean; adbPath: string };
  /** The log also goes to logs\ in the data folder (the Logs tab switches it). */
  logs: { writeToFile: boolean };
  /**
   * The id of the network card net.down and net.up measure ("" adds up the connected physical cards), and the host
   * net.ping.time pings ("" for none).
   */
  network: { adapter: string; pingHost: string };
  /** Dashboard in a web browser (iPhone, computers); off by default. */
  browser: { enabled: boolean };
}

/** A motherboard fan the LibreHardwareMonitor app reports (GET /api/admin/lhm/fans), in the app's order. */
export interface LhmFan {
  /** The app's SensorId ("/lpc/it8689e/0/fan/0"): what settings.json keeps. */
  id: string;
  /** As the app names it: "Fan #1", or "CPU Fan" on boards it knows. */
  name: string;
  /** Its speed now; null without a reading. */
  rpm: number | null;
}

/** A network card the Settings page offers (GET /api/admin/network/adapters). */
export interface NetworkAdapter {
  /** Stays the same across restarts: what settings.json keeps. */
  id: string;
  /** As Windows shows it, e.g. "Wi-Fi". */
  name: string;
  /** The device, e.g. "Intel(R) Wi-Fi 6 AX201". */
  description: string;
  connected: boolean;
  /** A physical card; virtual ones (a VPN) are listed only while they carry traffic. */
  hardware: boolean;
}

/** One log line (GET /api/admin/logs). */
export interface LogEntry {
  /** Grows by one with every line; starts again at 1 when the server restarts. */
  id: number;
  /** The server's local ISO time. */
  time: string;
  /** "trce", "dbug", "info", "warn", "fail" or "crit". */
  level: string;
  /** Where it comes from, e.g. "DeskDash.Server.Usb.UsbForwarder". */
  category: string;
  message: string;
  exception: string | null;
}

/** One of GET /api/admin/weather/places?name=&lang=: a place with the data key of its weather. */
export interface WeatherPlace {
  name: string;
  region?: string | null;
  country?: string | null;
  key: string;
}

/** One of GET /api/admin/rates/currencies. */
export interface CurrencyChoice {
  /** "PLN". */
  code: string;
  name: string;
  /** Whether the prices of cryptocurrencies come in it. */
  forCoins: boolean;
}

/** One of GET /api/admin/rates/coins, the biggest first. */
export interface CoinChoice {
  /** "bitcoin", as in its data key. */
  id: string;
  symbol: string;
  name: string;
}

/** One of GET /api/admin/feeds, and the answer of POST: a news feed added on this PC. */
export interface FeedChoice {
  id: string;
  /** What the feed calls itself. */
  name: string;
  url: string;
  key: string;
}

/** One of GET /api/admin/channels/{service}, and the answer of POST: a channel added on this PC. */
export interface ChannelChoice {
  id: string;
  name: string;
  /** "youtube" or "twitch". */
  service: string;
  key: string;
}

/** GET and PUT /api/admin/youtube: whether the key that YouTube's numbers need is saved. It is never given back. */
export interface YouTubeSettings {
  hasKey: boolean;
}

/** GET, POST (connect) and DELETE /api/admin/twitch: the account that Twitch's numbers need. */
export interface TwitchSettings {
  connected: boolean;
  /** Waiting for the user to confirm it on the page at `url`. */
  code: string | null;
  url: string | null;
  /** Why the last try, or the connection there was, ended. */
  problem: string | null;
}

/** One of GET /api/admin/calendars, and the answer of POST: a calendar added on this PC. Its address is never given back. */
export interface CalendarChoice {
  id: string;
  /** What the calendar calls itself. */
  name: string;
  /** The site it is on. */
  host: string;
  key: string;
  /** Its address was saved on another PC or by another user: it has to be added again. */
  lost: boolean;
}

/** GET and PUT /api/admin/obs: how OBS is reached on this PC, and whether it answers. */
export interface ObsSettings {
  port: number;
  /** The password itself is never given back. */
  hasPassword: boolean;
  state: 'ready' | 'off' | 'setup';
  /** Why it isn't ready. */
  message?: string;
}

/** GET and PUT /api/admin/claude: whether questions of Claude Code can be answered from devices. */
export interface ClaudeSettings {
  state: 'off' | 'on' | 'outdated' | 'blocked' | 'notInstalled';
  /** Claude Code's settings, where DeskDash adds its entry. */
  file: string;
}

/** One of GET /api/admin/apps, and the answer of POST and PUT: an app or a web page that devices may open on this PC. */
export interface AdminApp {
  id: string;
  name: string;
  kind: 'startMenu' | 'file' | 'web';
  /** What is opened: an app of the Start menu, a path or an address. */
  target: string;
  arguments?: string | null;
  /** Only a program or a batch file added by its path does. */
  takesArguments: boolean;
  /** The id of its icon for /api/apps/icon/{id}; none for a web page without a picture of its own. */
  icon?: string | null;
  /** The icon is a picture the user gave it. */
  ownIcon: boolean;
  /** The app or the file is gone from this PC. */
  missing: boolean;
}

/** One of GET /api/admin/shortcuts, and the answer of POST and PUT: a keyboard shortcut devices may press on this PC. */
export interface AdminShortcut {
  id: string;
  name: string;
  /** "Ctrl+Shift+M" (mobile/lib/shortcuts/keys.ts). */
  keys: string;
  /** A picture of mobile/lib/shortcuts/icons.ts; none: the key itself. */
  icon?: string | null;
}

/** One of GET /api/admin/apps/installed: an app of the Start menu. */
export interface InstalledApp {
  name: string;
  target: string;
}

/** GET /api/admin/logs?after=<id>. */
export interface AdminLogs {
  /** Oldest first. */
  entries: LogEntry[];
  /** The newest line's id: the next ?after=. */
  last: number;
  /** Lines after ?after= that the server no longer has in memory. */
  missed: boolean;
  writeToFile: boolean;
  folder: string;
  /** Today's log file, or null when there is none yet. */
  file: string | null;
}

/**
 * Body of PUT /api/admin/settings from the Settings tab: every section is optional on the server. Demand (hidden for
 * now) is left out, so its saved value stays.
 */
export type SettingsChange = Omit<SettingsValues, 'demand' | 'logs'>;


export interface RunningServer {
  port: number;
  securePort: number;
  /** The address from --urls or ASPNETCORE_URLS (Visual Studio: launchSettings.json); while set, the port is not used. */
  addressOverride: string | null;
}
