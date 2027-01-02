import * as signalR from '@microsoft/signalr';

import type {
  ActionResult,
  ClientKind,
  DataMessage,
  DataValue,
  HelloMessage,
  HistoryMessage,
  JsonValue,
  MouseStep,
  WelcomeMessage,
} from './types';

// No React and no React Native here: the client also runs under Node in the tests (client.test.ts).
// That is also why every import of a type is "import type": Node erases those and loads nothing.

/**
 * Protocol version this app speaks. The server takes a range (DeskProtocol in the server) and refuses an app outside
 * it in Hello, saying which of the two to update. Raise it only for a change an older server can't cope with, after
 * the server takes the new version; a test of the admin panel checks that this one is in the server's range.
 */
export const PROTOCOL_VERSION = 2;

/**
 * Seconds of readings kept per number key for charts: the chart's minute and a little more. Kept by time, not by
 * count: a key gets a reading at each change from the server and at each sample, so the readings per second vary.
 */
export const HISTORY_SECONDS = 70;

/** At most this many readings per key, whatever comes in. */
export const HISTORY_SIZE = 600;

/**
 * How often the value of every watched number key is written to its history, changed or not. The server sends
 * only changes, so without this a steady value (RAM at 51 % for a minute) would leave no line in the chart.
 */
export const SAMPLE_MS = 1000;

/** Waits before reconnect attempts, in ms; the last one repeats for as long as the app is open. */
export const RETRY_DELAYS = [1_000, 2_000, 5_000, 10_000, 30_000];

const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$/;

/** True for a data key the server accepts, e.g. "cpu.usage" or "gpu.0.temp" (same rule as DataKeys.IsValidKey). */
export function isDataKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export type ConnectionState =
  /** Not started yet, or paused (app in the background). */
  | { status: 'paused' }
  /** Trying to connect; retry: an attempt after a failed one or a lost connection (the server is likely gone). */
  | { status: 'connecting'; retry: boolean }
  | { status: 'connected'; server: string }
  /** Lost or could not connect; tries again at retryAt (ms since epoch). */
  | { status: 'waiting'; error: string; retryAt: number }
  /** The server refused this app (e.g. another protocol version); no more attempts until start() is called again. */
  | { status: 'refused'; error: string };

/** One reading of a number key: the phone's time in seconds (Date.now() / 1000) and the value. */
export interface HistoryPoint {
  t: number;
  v: number;
}

/** The part of a SignalR HubConnection the client uses; the tests pass a fake. */
export interface HubLike {
  start(): Promise<void>;
  stop(): Promise<void>;
  invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T>;
  on(method: string, handler: (...args: any[]) => void): void;
  onclose(callback: (error?: Error) => void): void;
}

export interface DeskClientOptions {
  /** Server address, e.g. https://192.168.0.102:5268. */
  url: string;
  /** Name shown in the server log, e.g. "Pixel 7". */
  device: string;
  /** "admin" for the admin panel (for the server's log); left out for devices. */
  kind?: ClientKind;
  /** The app's version, sent in Hello for the admin panel's device list. */
  app?: string;
  /**
   * Where the token for Hello comes from: a paired device's own, or the viewer token of the admin panel. Asked before
   * every connection, so a token that changed (the viewer token is new after a server restart) is picked up.
   * Without it (or when it gives null) the server refuses the connection. A throw counts as a failed attempt.
   */
  token?: () => Promise<string | null> | string | null;
  /**
   * True for a refusal that can pass by itself (e.g. Browser access turned off in Settings): the client keeps trying,
   * as after a lost connection. By default every refusal is final until {@link DeskClient.start}.
   */
  retryRefusal?: (error: string) => boolean;
  /** Builds the connection to {url}/hubs/desk; a SignalR HubConnection by default. */
  createHub?: (hubUrl: string) => HubLike;
  retryDelays?: readonly number[];
  historySize?: number;
  historySeconds?: number;
  sampleMs?: number;
}

const NO_HISTORY: readonly HistoryPoint[] = Object.freeze([]);

/** How long the last value of a key stays after nobody watches it (see {@link DeskClient.last}), */
const LAST_MS = 60_000;
/** and how long when it is watched again and the server has not sent a new one. */
const LAST_WATCHED_MS = 5_000;

interface Last {
  value: DataValue;
  history: readonly HistoryPoint[];
  until: number;
}

/**
 * One connection to the server's /hubs/desk for the whole app.
 *
 * - Widgets call {@link watch} for the keys they show. The first watcher of a key subscribes it on the server,
 *   the last one to leave unsubscribes it, so the server sends only what is on screen. Changes in one render
 *   (switching pages) go out together as one Subscribe and one Unsubscribe.
 * - Values are kept per key ({@link get}), with the last readings of numbers ({@link history}), and only the
 *   watchers of a key hear about its change.
 * - After a lost connection or a server restart it reconnects by itself, with growing waits, and subscribes again.
 *   {@link pause} closes the connection (app in the background), {@link start} opens it again at once.
 */
export class DeskClient {
  readonly url: string;

  private readonly hub: HubLike;
  private readonly device: string;
  private readonly kind: ClientKind | undefined;
  private readonly app: string | undefined;
  private readonly tokenSource: (() => Promise<string | null> | string | null) | undefined;
  /** The token of the current connection, for HTTP requests to the same server ({@link authHeaders}). */
  private token: string | null = null;
  private readonly retryRefusal: (error: string) => boolean;
  private readonly retryDelays: readonly number[];
  private readonly historySize: number;
  private readonly historySeconds: number;
  private readonly sampleMs: number;

  private state: ConnectionState = { status: 'paused' };
  private readonly stateListeners = new Set<() => void>();
  private readonly dashboardListeners = new Set<() => void>();
  private readonly catalogListeners = new Set<() => void>();
  /** Whether a connection was up before: after a reconnect the dashboards may have changed meanwhile. */
  private connectedBefore = false;
  private readonly values = new Map<string, DataValue>();
  private readonly histories = new Map<string, readonly HistoryPoint[]>();
  private readonly lasts = new Map<string, Last>();
  private readonly forgetListeners = new Set<() => void>();
  private forgetTimer: ReturnType<typeof setTimeout> | undefined;
  /** Watchers per key; the number of watchers is the key's reference count. */
  private readonly watchers = new Map<string, Set<() => void>>();
  /** Keys subscribed on the server in the current connection. */
  private subscribed = new Set<string>();

  private running = false;
  /** Grows with every connection attempt and every pause; async work of an older attempt sees it and stops. */
  private attempt = 0;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stopping: Promise<void> = Promise.resolve();
  private syncQueued = false;
  private syncing: Promise<void> = Promise.resolve();
  private sampleTimer: ReturnType<typeof setInterval> | undefined;
  /** See clockShift; measured anew on every connection, as either clock may be set right meanwhile. */
  private shift: number | undefined;

  constructor(options: DeskClientOptions) {
    this.url = options.url;
    this.device = options.device;
    this.kind = options.kind;
    this.app = options.app;
    this.tokenSource = options.token;
    this.retryRefusal = options.retryRefusal ?? (() => false);
    this.retryDelays = options.retryDelays ?? RETRY_DELAYS;
    this.historySize = options.historySize ?? HISTORY_SIZE;
    this.historySeconds = options.historySeconds ?? HISTORY_SECONDS;
    this.sampleMs = options.sampleMs ?? SAMPLE_MS;
    this.hub = (options.createHub ?? createSignalRHub)(`${options.url}/hubs/desk`);
    this.hub.on('Data', (message: DataMessage) => this.receive(message));
    this.hub.on('History', (message: HistoryMessage) => this.receiveHistory(message));
    this.hub.on('DashboardsChanged', () => this.dashboardsChanged());
    this.hub.on('CatalogChanged', () => this.catalogListeners.forEach(listener => listener()));
    this.hub.onclose(error => this.closed(error));
  }

  // Connection

  getState = (): ConnectionState => this.state;

  onStateChange = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  /**
   * Called when the server says a dashboard was added, changed or removed (in the admin panel or by editing a file),
   * and after every reconnect, since it may have changed while the app had no connection. Fetch the dashboard again.
   */
  onDashboardsChanged = (listener: () => void): (() => void) => {
    this.dashboardListeners.add(listener);
    return () => this.dashboardListeners.delete(listener);
  };

  /**
   * Called when the server says the catalog changed (a state changed, e.g. the CPU temperature started working). Fetch GET /api/catalog
   * again. (A reconnect is not reported here: the catalog is fetched at every connection anyway.)
   */
  onCatalogChanged = (listener: () => void): (() => void) => {
    this.catalogListeners.add(listener);
    return () => this.catalogListeners.delete(listener);
  };

  /**
   * Headers for HTTP requests to this server (GET /api/catalog, /api/dashboards): "Authorization: Bearer <token>"
   * with the token of the current connection; empty before the first connection or without a token.
   */
  authHeaders = (): Record<string, string> => (this.token ? { Authorization: `Bearer ${this.token}` } : {});

  /** Connects, or tries again at once when waiting. Does nothing while connecting or connected. */
  start(): void {
    this.running = true;
    if (this.state.status !== 'connected' && this.state.status !== 'connecting') {
      void this.connect();
    }
  }

  /** Closes the connection and stops reconnecting. Values stay; {@link start} picks up from here. */
  pause(): void {
    this.running = false;
    this.attempt++;
    this.failures = 0; // back in the app later: a fresh first attempt, with the short wait
    this.clearRetry();
    this.setState({ status: 'paused' }); // before stop(), so closed() knows the stop was ours
    this.stopHub();
  }

  private async connect(): Promise<void> {
    this.shift = undefined;
    const attempt = ++this.attempt;
    this.clearRetry();
    this.setState({ status: 'connecting', retry: this.failures > 0 });
    await this.stopping;
    if (attempt !== this.attempt) return;

    let token: string | null;
    try {
      token = this.tokenSource ? await this.tokenSource() : null;
    } catch (error) {
      if (attempt === this.attempt) this.retryLater(`No token: ${errorText(error)}`);
      return;
    }
    if (attempt !== this.attempt) return;

    try {
      await this.hub.start();
    } catch (error) {
      if (attempt === this.attempt) this.retryLater(errorText(error));
      return;
    }

    let welcome: WelcomeMessage;
    try {
      const hello: HelloMessage = {
        protocol: PROTOCOL_VERSION,
        device: this.device,
        token,
        ...(this.kind ? { kind: this.kind } : {}),
        ...(this.app ? { app: this.app } : {}),
      };
      welcome = await this.hub.invoke<WelcomeMessage>('Hello', hello);
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.stopHub();
      const refusal = serverError(error);
      if (refusal && !this.retryRefusal(refusal)) {
        // The server answered and said no (another protocol version, not paired): trying again would get the same answer.
        this.running = false;
        this.setState({ status: 'refused', error: refusal });
      } else {
        this.retryLater(refusal ?? errorText(error));
      }
      return;
    }

    if (attempt !== this.attempt) return;
    this.token = token;
    this.failures = 0;
    this.subscribed = new Set();
    this.setState({ status: 'connected', server: welcome.server });
    this.queueSync();
    if (this.connectedBefore) this.dashboardsChanged();
    this.connectedBefore = true;
  }

  private closed(error?: Error): void {
    // Also called after our own stop(); only a connection that was up and dropped by itself matters here.
    if (this.state.status !== 'connected') return;
    this.attempt++;
    this.retryLater(error?.message ?? 'Connection closed');
  }

  private retryLater(error: string): void {
    if (!this.running) return;
    const delay = this.retryDelays[Math.min(this.failures, this.retryDelays.length - 1)];
    this.failures++;
    this.setState({ status: 'waiting', error, retryAt: Date.now() + delay });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.connect();
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private stopHub(): void {
    this.stopping = this.hub.stop().catch(() => undefined);
  }

  private dashboardsChanged(): void {
    this.dashboardListeners.forEach(listener => listener());
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    // Readings only while connected: no line is drawn over the time the app had no data.
    if (state.status === 'connected' && this.sampleTimer === undefined) {
      this.sampleTimer = setInterval(() => this.sample(), this.sampleMs);
    } else if (state.status !== 'connected' && this.sampleTimer !== undefined) {
      clearInterval(this.sampleTimer);
      this.sampleTimer = undefined;
    }
    this.stateListeners.forEach(listener => listener());
  }

  // Data

  /**
   * Starts watching a data key: the listener hears every new value of it. Returns the function that stops
   * watching. A key that is not a valid data key is never sent to the server and never gets a value.
   */
  watch = (key: string, listener: () => void): (() => void) => {
    let set = this.watchers.get(key);
    if (!set) {
      set = new Set();
      this.watchers.set(key, set);
      this.queueSync();
    }

    // A wrapper of our own, so one function watching twice counts twice.
    const entry = () => listener();
    set.add(entry);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      set.delete(entry);
      if (set.size === 0 && this.watchers.get(key) === set) {
        this.watchers.delete(key);
        this.queueSync();
      }
    };
  };

  /** The last value of a key, or undefined before the first one arrives. */
  get = (key: string): DataValue | undefined => this.values.get(key);

  /**
   * The last readings of a number key, oldest first: one when a value arrives and one every second while connected,
   * so a steady value is a flat line and a pause in the connection is a gap. The same array until a new reading.
   */
  history = (key: string): readonly HistoryPoint[] => this.histories.get(key) ?? NO_HISTORY;

  /**
   * What {@link get} gave before the last watcher left, for a minute, or until the new value is there: for a page that
   * comes back or waits beside the open one, so it does not start empty. {@link get} itself forgets it at once.
   */
  last = (key: string): DataValue | undefined => this.lasts.get(key)?.value;

  /** The readings that went with {@link last}. */
  lastHistory = (key: string): readonly HistoryPoint[] => this.lasts.get(key)?.history ?? NO_HISTORY;

  /** Called when some {@link last} values are gone, for those who show them without watching the key. */
  onForget = (listener: () => void): (() => void) => {
    this.forgetListeners.add(listener);
    return () => this.forgetListeners.delete(listener);
  };

  private forgetLater(): void {
    clearTimeout(this.forgetTimer);
    this.forgetTimer = undefined;
    if (this.lasts.size === 0) return;
    const next = Math.min(...[...this.lasts.values()].map(last => last.until));
    this.forgetTimer = setTimeout(() => this.forget(), Math.max(0, next - Date.now()) + 1);
    // Node (the tests) would wait for it at the end; there is nothing to wait for.
    (this.forgetTimer as { unref?: () => void }).unref?.();
  }

  private forget(): void {
    const now = Date.now();
    const gone = [...this.lasts].filter(([, last]) => last.until <= now).map(([key]) => key);
    gone.forEach(key => this.lasts.delete(key));
    this.forgetLater();
    if (gone.length === 0) return;
    gone.forEach(key => this.watchers.get(key)?.forEach(listener => listener()));
    this.forgetListeners.forEach(listener => listener());
  }

  /**
   * How far this device's clock is ahead of the PC's, in ms (negative: behind), with the way of a message in it; 0 before
   * the first one. Added to a time of the PC it gives that moment on this device's clock.
   */
  clockShift = (): number => this.shift ?? 0;

  private receive(message: DataMessage): void {
    // The server says whole seconds, so each message is up to a second off: the least of them is the nearest.
    this.shift = Math.min(this.shift ?? Infinity, Date.now() - message.ts * 1000);
    for (const [key, value] of Object.entries(message.values)) {
      const set = this.watchers.get(key);
      if (!set) continue; // sent before our Unsubscribe reached the server

      this.values.set(key, value);
      const last = this.lasts.get(key);
      if (last) {
        // Its readings go on from there; the server's last minute, which comes next, fills the gap.
        if (!this.histories.has(key) && last.history.length > 0) this.histories.set(key, last.history);
        this.lasts.delete(key);
      }
      if (typeof value.v === 'number') this.record(key, value.v);
      set.forEach(listener => listener());
    }
  }

  /**
   * The server's last minute of keys just subscribed to (after a start or a reconnect): put before the readings this
   * client has of its own, so a chart is full at once and a pause in the connection is filled in. Times are moved to
   * this device's clock (the PC's and the phone's may differ).
   */
  private receiveHistory(message: HistoryMessage): void {
    const shift = Date.now() / 1000 - message.ts;
    const oldest = Date.now() / 1000 - this.historySeconds;
    for (const [key, series] of Object.entries(message.keys)) {
      const set = this.watchers.get(key);
      if (!set) continue;
      const kept: HistoryPoint[] = [];
      series.v.forEach((v, i) => {
        const t = series.from + i + shift;
        if (v !== null && t >= oldest) kept.push({ t, v });
      });
      if (kept.length === 0) continue;
      const last = kept[kept.length - 1].t;
      const own = (this.histories.get(key) ?? NO_HISTORY).filter(p => p.t > last + 0.5);
      this.histories.set(key, [...kept, ...own].slice(-this.historySize));
      set.forEach(listener => listener());
    }
  }

  /** Writes the current value of every watched number key, unless it got a reading just now. */
  private sample(): void {
    const now = Date.now() / 1000;
    for (const [key, set] of this.watchers) {
      const value = this.values.get(key)?.v;
      if (typeof value !== 'number') continue;
      const last = this.histories.get(key)?.at(-1);
      if (last && now - last.t < this.sampleMs / 2000) continue;
      this.record(key, value, now);
      set.forEach(listener => listener());
    }
  }

  private record(key: string, value: number, t = Date.now() / 1000): void {
    const points = this.histories.get(key) ?? NO_HISTORY;
    const oldest = t - this.historySeconds;
    let from = Math.max(0, points.length - this.historySize + 1);
    while (from < points.length && points[from].t < oldest) from++;
    this.histories.set(key, [...points.slice(from), { t, v: value }]);
  }

  // Subscriptions

  /** Brings the server's subscriptions in line with the watched keys, once per batch of changes. */
  private queueSync(): void {
    if (this.syncQueued || this.state.status !== 'connected') return;
    this.syncQueued = true;
    setTimeout(() => {
      this.syncQueued = false;
      this.syncing = this.syncing.then(() => this.sync());
    }, 0);
  }

  private async sync(): Promise<void> {
    if (this.state.status !== 'connected') return;
    const attempt = this.attempt;
    const add = [...this.watchers.keys()].filter(key => !this.subscribed.has(key) && isDataKey(key));
    const remove = [...this.subscribed].filter(key => !this.watchers.has(key));

    for (const key of remove) {
      this.subscribed.delete(key);
      // Nobody shows it now; an old value or a chart with a gap would be wrong when it comes back later (see last).
      const value = this.values.get(key);
      if (value) this.lasts.set(key, { value, history: this.history(key), until: Date.now() + LAST_MS });
      this.values.delete(key);
      this.histories.delete(key);
    }
    for (const key of add) {
      this.subscribed.add(key);
      const last = this.lasts.get(key);
      if (last) last.until = Math.min(last.until, Date.now() + LAST_WATCHED_MS);
    }
    this.forgetLater();

    try {
      if (remove.length > 0) await this.hub.invoke('Unsubscribe', remove);
      if (add.length > 0) await this.hub.invoke('Subscribe', add);
    } catch (error) {
      if (attempt !== this.attempt) return; // the connection went away; the next one subscribes everything again
      add.forEach(key => this.subscribed.delete(key));
      console.warn(`DeskDash: subscribing ${add.join(', ')} failed: ${errorText(error)}`);
    }
  }

  // Actions

  /** Runs an action on the server. Never throws: a problem comes back as { ok: false, error, code }. */
  action(id: string, value?: JsonValue): Promise<ActionResult> {
    return this.run('Action', id, value === undefined ? null : { value });
  }

  /** Moves the PC's pointer and clicks. Steps of calls made one after another are done in that order. Never throws either. */
  mouse(steps: MouseStep[]): Promise<ActionResult> {
    return this.run('Mouse', steps);
  }

  private async run(method: string, ...args: unknown[]): Promise<ActionResult> {
    if (this.state.status !== 'connected') {
      return { ok: false, error: 'Not connected to the server', code: 'notConnected' };
    }

    try {
      return await this.hub.invoke<ActionResult>(method, ...args);
    } catch (error) {
      const refusal = serverError(error);
      return refusal
        ? { ok: false, error: refusal, code: 'failed' }
        : { ok: false, error: errorText(error), code: 'notConnected' };
    }
  }
}

function createSignalRHub(hubUrl: string): HubLike {
  return new signalR.HubConnectionBuilder()
    .withUrl(hubUrl)
    .configureLogging({
      // console.error/warn would put a red box over the app at every failed attempt; the state says enough.
      log: (level, message) => {
        if (level >= signalR.LogLevel.Warning) console.log(`SignalR: ${message}`);
      },
    })
    .build();
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The message of a HubException thrown by the server (SignalR sends only those to clients), or null when the
 * call failed on the way, e.g. "Invocation canceled due to the underlying connection being closed."
 */
function serverError(error: unknown): string | null {
  const text = errorText(error);
  const marker = 'HubException: ';
  const at = text.indexOf(marker);
  return at < 0 ? null : text.slice(at + marker.length);
}
