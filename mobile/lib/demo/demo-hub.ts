import { PROTOCOL_VERSION, type HubLike } from '../protocol/client.ts';
import type { ActionResult, DataMessage, DataValue, HistoryMessage, JsonValue, WelcomeMessage } from '../protocol/types';
import { DEMO_DEVICES, DEMO_HISTORY_KEYS, DEMO_MICROPHONES, DEMO_SERVER, demoDataValue, demoValues, initialAudio, levelsOf, type DemoAudio } from './demo-data.ts';
import { DEMO_APPS, DEMO_RUNNING, demoApps } from './demo-apps.ts';
import { demoCalendar } from './demo-calendars.ts';
import { actOnObs, demoObs, initialObs, type DemoObs } from './demo-obs.ts';
import { demoChannel } from './demo-channels.ts';
import { demoFeed } from './demo-feeds.ts';
import { DEMO_SHORTCUTS, demoShortcuts } from './demo-shortcuts.ts';
import { demoRate } from './demo-rates.ts';
import { demoAir, demoWeather } from './demo-weather.ts';
import { chooseSource, nextTrack, playPause, previousTrack, seekTrack, setAppVolume } from './demo-media.ts';
import type { SimulatedServer } from './simulation.ts';

export interface DemoHubOptions {
  /** The time in ms; Date.now by default (the tests pass their own). */
  now?: () => number;
  /** How often values change, in ms. */
  tickMs?: number;
  /**
   * The web simulation's server: the audio and the dashboards (whose levels mark the values) are its, shared with
   * the other hubs on it, and its changes are sent at once. Left out (the app's demo): a sound card of its own.
   */
  server?: SimulatedServer;
  /** The server version Hello answers with; DEMO_SERVER by default. */
  version?: string;
  /**
   * Whether a new phone dashboard on the server is a DashboardsChanged: yes for the phone (it shows that one), no for
   * the panel, whose editor opening a dashboard sets it; two editors in two tabs would answer each other forever.
   */
  phoneEvents?: boolean;
}

/** Seconds of history sent after a Subscribe, as the server keeps. */
const HISTORY_SECONDS = 60;

/**
 * Plays the server for the demo, in place of a SignalR connection: answers Hello, sends the subscribed keys (all of
 * them at first, then only what changed, once a second), their last minute, and runs the audio actions on a
 * made-up sound card. Messages come a moment after the call, as from a server.
 */
export class DemoHub implements HubLike {
  /** The demo's apps that run, more with every one opened; each hub has its own. */
  private readonly runningApps = new Set(DEMO_RUNNING);
  /** Its OBS, each hub's own too. */
  private obs: DemoObs;
  private readonly now: () => number;
  private readonly tickMs: number;
  private readonly handlers = new Map<string, (...args: any[]) => void>();
  private readonly closeCallbacks: ((error?: Error) => void)[] = [];
  private readonly subscribed = new Set<string>();
  /** What each subscribed key last got, as JSON, so a tick sends only changes. */
  private readonly sent = new Map<string, string>();
  private readonly server?: SimulatedServer;
  private readonly version: string;
  private readonly phoneEvents: boolean;
  private ownAudio: DemoAudio = initialAudio();
  private stopListening: (() => void) | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(options: DemoHubOptions = {}) {
    this.now = options.now ?? Date.now;
    this.tickMs = options.tickMs ?? 1000;
    this.server = options.server;
    this.version = options.version ?? DEMO_SERVER;
    this.phoneEvents = options.phoneEvents ?? true;
    this.obs = initialObs(this.second());
  }

  private get audio(): DemoAudio {
    return this.server?.audio() ?? this.ownAudio;
  }

  private set audio(audio: DemoAudio) {
    if (this.server) this.server.setAudio(audio);
    else this.ownAudio = audio;
  }

  async start(): Promise<void> {
    this.running = true;
    this.timer = setInterval(() => this.send([...this.subscribed], false), this.tickMs);
    this.stopListening = this.server?.onChange(change => {
      if (change === 'dashboards' || (change === 'phone' && this.phoneEvents)) this.emit('dashboardschanged', undefined);
      // New audio, or new levels: the values that changed go out now, not at the next tick.
      this.later(() => this.send([...this.subscribed], false));
    });
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    this.timer = undefined;
    this.stopListening?.();
    this.stopListening = undefined;
    this.subscribed.clear();
    this.sent.clear();
    this.closeCallbacks.forEach(callback => callback());
  }

  async invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    switch (method) {
      case 'Hello':
        return { protocol: PROTOCOL_VERSION, server: this.version } satisfies WelcomeMessage as T;
      case 'Subscribe': {
        const keys = (args[0] as string[]).filter(key => !this.subscribed.has(key));
        keys.forEach(key => this.subscribed.add(key));
        this.later(() => {
          this.send(keys, true);
          this.sendHistory(keys);
        });
        return undefined as T;
      }
      case 'Unsubscribe':
        for (const key of args[0] as string[]) {
          this.subscribed.delete(key);
          this.sent.delete(key);
        }
        return undefined as T;
      case 'Action': {
        const body = args[1] as { value?: JsonValue } | null;
        const result = this.act(args[0] as string, body?.value);
        if (result.ok) this.later(() => this.send([...this.subscribed], false));
        return result as T;
      }
      case 'Mouse':
        // Nothing moves.
        return { ok: true } satisfies ActionResult as T;
      default:
        throw new Error(`Method does not exist: ${method}`);
    }
  }

  on(method: string, handler: (...args: any[]) => void): void {
    this.handlers.set(method.toLowerCase(), handler);
  }

  onclose(callback: (error?: Error) => void): void {
    this.closeCallbacks.push(callback);
  }

  private act(id: string, value: JsonValue | undefined): ActionResult {
    switch (id) {
      case 'audio.setVolume':
        if (typeof value !== 'number' || !Number.isFinite(value)) return invalid('a number from 0 to 100');
        this.audio = { ...this.audio, volume: Math.round(Math.min(100, Math.max(0, value))) };
        return { ok: true };
      case 'audio.setMute':
        if (typeof value !== 'boolean') return invalid('true or false');
        this.audio = { ...this.audio, muted: value };
        return { ok: true };
      case 'audio.toggleMute':
        this.audio = { ...this.audio, muted: !this.audio.muted };
        return { ok: true };
      case 'audio.setDefaultDevice':
        if (!DEMO_DEVICES.some(device => device.id === value)) return invalid('the id of an output device');
        this.audio = { ...this.audio, device: value as string };
        return { ok: true };
      case 'mic.setVolume':
        if (typeof value !== 'number' || !Number.isFinite(value)) return invalid('a number from 0 to 100');
        this.audio = { ...this.audio, mic: { ...this.audio.mic, volume: Math.round(Math.min(100, Math.max(0, value))) } };
        return { ok: true };
      case 'mic.setMute':
        if (typeof value !== 'boolean') return invalid('true or false');
        this.audio = { ...this.audio, mic: { ...this.audio.mic, muted: value } };
        return { ok: true };
      case 'mic.toggleMute':
        this.audio = { ...this.audio, mic: { ...this.audio.mic, muted: !this.audio.mic.muted } };
        return { ok: true };
      case 'mic.setDefaultDevice':
        if (!DEMO_MICROPHONES.some(device => device.id === value)) return invalid('the id of a microphone');
        this.audio = { ...this.audio, mic: { ...this.audio.mic, device: value as string } };
        return { ok: true };
      case 'media.playPause':
        this.audio = { ...this.audio, media: playPause(this.audio.media, this.second()) };
        return { ok: true };
      case 'media.next':
        this.audio = { ...this.audio, media: nextTrack(this.audio.media, this.second()) };
        return { ok: true };
      case 'media.prev':
        this.audio = { ...this.audio, media: previousTrack(this.audio.media, this.second()) };
        return { ok: true };
      case 'media.seek':
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return invalid('a number of seconds from 0');
        this.audio = { ...this.audio, media: seekTrack(this.audio.media, this.second(), value) };
        return { ok: true };
      case 'media.setSource': {
        const media = typeof value === 'string' ? chooseSource(this.audio.media, value) : null;
        if (!media) return invalid('"auto" or the id of one of media.now\'s sources');
        this.audio = { ...this.audio, media };
        return { ok: true };
      }
      case 'media.setVolume':
        if (typeof value !== 'number' || !Number.isFinite(value)) return invalid('a number from 0 to 100');
        this.audio = { ...this.audio, media: setAppVolume(this.audio.media, value) };
        return { ok: true };
      case 'apps.open': {
        // Nothing opens; the app runs from then on.
        const app = DEMO_APPS.find(a => a.id === value);
        if (!app) return invalid('the id of an app');
        this.runningApps.add(app.id);
        return { ok: true };
      }
      case 'shortcuts.press':
        // Nothing is pressed.
        return DEMO_SHORTCUTS.some(s => s.id === value) ? { ok: true } : invalid('the id of a shortcut');
      default: {
        const obs = actOnObs(this.obs, id, value, this.second());
        if (obs === undefined) return { ok: false, code: 'unknownAction', error: `Unknown action: ${id}` };
        if (obs === null) return invalid('what OBS has');
        this.obs = obs;
        return { ok: true };
      }
    }
  }

  /** The Unix second now, as the values are made for. */
  private second(): number {
    return Math.floor(this.now() / 1000);
  }

  /** Sends the keys' values: all of them, or only those that changed since they were last sent. */
  private send(keys: string[], all: boolean): void {
    if (!this.running || keys.length === 0) return;
    const ms = this.now();
    const now = demoValues(this.second(), this.audio);
    const levels = this.server && levelsOf(this.server.dashboards());
    const values: Record<string, DataValue> = {};
    for (const key of keys) {
      if (!this.subscribed.has(key)) continue;
      const value = demoDataValue(key, key in now ? now[key] : (demoWeather(key, this.second()) ?? demoAir(key, this.second()) ?? demoRate(key, this.second()) ?? demoFeed(key, this.second()) ?? demoChannel(key, this.second()) ?? demoCalendar(key, this.second()) ?? demoApps(key, this.runningApps) ?? demoShortcuts(key) ?? demoObs(key, this.second(), this.obs) ?? null), levels);
      const json = JSON.stringify(value);
      if (!all && this.sent.get(key) === json) continue;
      this.sent.set(key, json);
      values[key] = value;
    }
    if (Object.keys(values).length > 0) this.emit('data', { ts: ms / 1000, values } satisfies DataMessage);
  }

  private sendHistory(keys: string[]): void {
    const wanted = keys.filter(key => DEMO_HISTORY_KEYS.includes(key) && this.subscribed.has(key));
    if (!this.running || wanted.length === 0) return;
    const ms = this.now();
    const from = Math.floor(ms / 1000) - HISTORY_SECONDS;
    const series: HistoryMessage['keys'] = {};
    for (const key of wanted) series[key] = { from, v: [] };
    for (let t = from; t < from + HISTORY_SECONDS; t++) {
      const values = demoValues(t, this.audio);
      for (const key of wanted) series[key].v.push(values[key] as number);
    }
    this.emit('history', { ts: ms / 1000, keys: series } satisfies HistoryMessage);
  }

  private emit(method: string, message: unknown): void {
    this.handlers.get(method)?.(message);
  }

  private later(work: () => void): void {
    setTimeout(work, 0);
  }
}

const invalid = (expected: string): ActionResult => ({ ok: false, code: 'invalidArguments', error: `Expected ${expected}.` });
