import { MAX_COVERED_BOTTOM, MAX_COVERED_PLACES } from '../covered-bottom.ts';
import type { Dashboard } from '../protocol/types';
import { DEMO_DASHBOARD, DEMO_DEVICES, DEMO_MICROPHONES, initialAudio, type DemoAudio, type DemoMicrophone } from './demo-data.ts';
import { copyMedia, isDemoMedia } from './demo-media.ts';

/**
 * The simulated server of the web simulation (the public page that shows DeskDash without installing it): the
 * dashboards, the audio and which dashboard the phone shows, kept in the browser. The admin panel and the phone app
 * on that page both talk to it; neither is built with it in a normal build.
 *
 * Saved in one localStorage entry, so a visitor's changes stay in their browser only. A BroadcastChannel tells the
 * other tabs (and the phone frame beside the panel) about each change.
 */

/** localStorage, or a stand-in in tests. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** BroadcastChannel, or a stand-in in tests. A message is never delivered back to the channel that sent it. */
export interface Channel {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export type SimulationChange = 'dashboards' | 'audio' | 'phone';

export const STORAGE_KEY = 'deskdash.simulation';
const PROFILES = ['phone-portrait', 'phone-landscape'];
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_NAME_LENGTH = 100;

interface State {
  version: 1;
  dashboards: Dashboard[];
  /** The dashboard the phone shows; left out: the first. */
  phone?: string;
  audio: DemoAudio;
}

interface ChangeMessage {
  deskdashSimulation: SimulationChange[];
  /** The whole state after the change: the other pages take it, also when storage is blocked. */
  state: State;
}

/**
 * The simulation's first dashboard: the app's demo without the GPU temperature, RAM in its place, so the two bottom rows
 * of the first page are free for widgets the visitor adds or moves in the editor (the app's own demo stays full).
 */
export const SIMULATION_START: Dashboard = (() => {
  const dashboard = structuredClone(DEMO_DASHBOARD);
  const first = dashboard.pages[0];
  first.widgets = first.widgets.filter(widget => widget.id !== 'gpu-temp');
  const ram = first.widgets.find(widget => widget.id === 'ram');
  if (ram) ram.position = { row: 2, column: 2, rowSpan: 2, columnSpan: 2 };
  return dashboard;
})();

const seed = (): State => ({ version: 1, dashboards: [structuredClone(SIMULATION_START)], phone: SIMULATION_START.id, audio: initialAudio() });

export class SimulatedServer {
  private state: State;
  private readonly store?: KeyValueStore;
  private readonly channel?: Channel;
  private readonly listeners = new Set<(change: SimulationChange) => void>();

  constructor(options: { store?: KeyValueStore; channel?: Channel } = {}) {
    this.store = options.store;
    this.channel = options.channel;
    this.state = this.load();
    if (this.channel) {
      this.channel.onmessage = event => {
        const message = event.data as Partial<ChangeMessage> | null;
        const changes = message?.deskdashSimulation;
        if (!Array.isArray(changes)) return;
        this.state = parseState(message?.state) ?? this.load();
        changes.forEach(change => this.notify(change));
      };
    }
  }

  dashboards(): Dashboard[] {
    return structuredClone(this.state.dashboards);
  }

  dashboard(id: string): Dashboard | undefined {
    const found = this.state.dashboards.find(d => d.id === id);
    return found && structuredClone(found);
  }

  /** Saves a new dashboard or replaces one with the same id; or the problems that keep it from being saved. */
  save(dashboard: Dashboard): { created: boolean } | { problems: string[] } {
    const problems = checkDashboard(dashboard);
    if (problems.length > 0) return { problems };
    const copy = structuredClone(dashboard);
    const index = this.state.dashboards.findIndex(d => d.id === dashboard.id);
    if (index >= 0) this.state.dashboards[index] = copy;
    else this.state.dashboards.push(copy);
    this.changed(['dashboards']);
    return { created: index < 0 };
  }

  remove(id: string): boolean {
    const before = this.state.dashboards.length;
    this.state.dashboards = this.state.dashboards.filter(d => d.id !== id);
    if (this.state.dashboards.length === before) return false;
    this.changed(this.state.phone === id ? ['dashboards', 'phone'] : ['dashboards']);
    return true;
  }

  /** The dashboard the phone shows: the one chosen last, or the first; none when there are no dashboards. */
  phoneDashboardId(): string | undefined {
    const ids = this.state.dashboards.map(d => d.id);
    return this.state.phone && ids.includes(this.state.phone) ? this.state.phone : ids[0];
  }

  /** The dashboard the phone shows (phoneDashboardId); none when there are no dashboards. */
  phoneDashboard(): Dashboard | undefined {
    const id = this.phoneDashboardId();
    return id === undefined ? undefined : this.dashboard(id);
  }

  setPhoneDashboard(id: string): void {
    if (this.state.phone === id) return;
    this.state.phone = id;
    this.changed(['phone']);
  }

  audio(): DemoAudio {
    return copyAudio(this.state.audio);
  }

  setAudio(audio: DemoAudio): void {
    this.state.audio = copyAudio(audio);
    this.changed(['audio']);
  }

  /** Back to the start: the demo dashboard and the first audio. */
  reset(): void {
    this.state = seed();
    try {
      this.store?.removeItem(STORAGE_KEY);
    } catch {
      // Storage blocked: the state lives in memory only.
    }
    this.changed(['dashboards', 'audio', 'phone'], false);
  }

  onChange(listener: (change: SimulationChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(changes: SimulationChange[], save = true): void {
    if (save) {
      try {
        this.store?.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        // Storage blocked or full: the state lives in memory only.
      }
    }
    this.channel?.postMessage({ deskdashSimulation: changes, state: this.state } satisfies ChangeMessage);
    changes.forEach(change => this.notify(change));
  }

  private notify(change: SimulationChange): void {
    this.listeners.forEach(listener => listener(change));
  }

  /** The stored state, or the seed when there is none or it can't be used. */
  private load(): State {
    let text: string | null = null;
    try {
      text = this.store?.getItem(STORAGE_KEY) ?? null;
    } catch {
      // Storage blocked: keep what is in memory.
      return this.state ?? seed();
    }
    if (text === null) return this.state && this.store === undefined ? this.state : seed();
    try {
      return parseState(JSON.parse(text)) ?? seed();
    } catch {
      return seed();
    }
  }
}

/** A stored or sent state, if it can be used. */
function parseState(data: unknown): State | undefined {
  const value = data as Partial<State> | null | undefined;
  // Saved before the microphone or the music player came, or with one the demo no longer has: with that one as at the
  // start, the rest kept.
  const stored = value?.audio && typeof value.audio === 'object' ? (value.audio as Partial<DemoAudio>) : undefined;
  const audio = stored
    ? { ...stored, mic: isMicrophone(stored.mic) ? stored.mic : initialAudio().mic, media: isDemoMedia(stored.media) ? stored.media : initialAudio().media }
    : undefined;
  if (value?.version !== 1 || !Array.isArray(value.dashboards) || !isAudio(audio)) return undefined;
  if (value.dashboards.some(d => checkDashboard(d).length > 0)) return undefined;
  return { version: 1, dashboards: structuredClone(value.dashboards), phone: typeof value.phone === 'string' ? value.phone : undefined, audio: copyAudio(audio) };
}

function copyAudio(audio: DemoAudio): DemoAudio {
  return { ...audio, mic: { ...audio.mic }, media: copyMedia(audio.media) };
}

function isAudio(value: unknown): value is DemoAudio {
  const audio = value as Partial<DemoAudio> | null;
  return (
    typeof audio?.volume === 'number' &&
    audio.volume >= 0 &&
    audio.volume <= 100 &&
    typeof audio.muted === 'boolean' &&
    DEMO_DEVICES.some(device => device.id === audio.device) &&
    isMicrophone(audio.mic) &&
    isDemoMedia(audio.media)
  );
}

function isMicrophone(value: unknown): value is DemoMicrophone {
  const mic = value as Partial<DemoMicrophone> | null | undefined;
  return (
    typeof mic?.volume === 'number' &&
    mic.volume >= 0 &&
    mic.volume <= 100 &&
    typeof mic.muted === 'boolean' &&
    DEMO_MICROPHONES.some(device => device.id === mic.device)
  );
}

/**
 * The problems that keep a dashboard from being saved: only those the panel's editor can run into (the server's
 * full rules are in DeskDash.Core DashboardRules; the messages follow it).
 */
export function checkDashboard(value: unknown): string[] {
  const dashboard = value as Partial<Dashboard> | null;
  if (typeof dashboard !== 'object' || dashboard === null) return ['The dashboard is not an object.'];
  const errors: string[] = [];
  if (typeof dashboard.id !== 'string' || !ID.test(dashboard.id)) {
    errors.push(`id: '${String(dashboard.id)}' is not a valid id (lowercase letters, digits, '-' and '_', up to 64 characters).`);
  }
  if (typeof dashboard.name !== 'string' || dashboard.name.trim() === '') errors.push('name: must not be empty.');
  else if (dashboard.name.length > MAX_NAME_LENGTH) errors.push(`name: longer than ${MAX_NAME_LENGTH} characters.`);
  if (typeof dashboard.profile !== 'string' || !PROFILES.includes(dashboard.profile)) {
    errors.push(`profile: '${String(dashboard.profile)}' is not one of ${PROFILES.join(', ')}.`);
  }
  const covered = dashboard.coveredBottom ?? 0;
  if (!Number.isInteger(covered) || covered < 0 || covered > MAX_COVERED_BOTTOM) {
    errors.push(`coveredBottom: ${covered} is out of range 0–${MAX_COVERED_BOTTOM} (percent of the screen's height).`);
  }
  const also = dashboard.coveredAlso ?? [];
  if (also.length >= MAX_COVERED_PLACES) errors.push(`coveredAlso: ${also.length} places; at most ${MAX_COVERED_PLACES - 1} are allowed.`);
  [{ from: dashboard.coveredFrom ?? 0, to: dashboard.coveredTo ?? 100 }, ...also].forEach(({ from, to }, i) => {
    if (from >= 0 && to <= 100 && from < to) return;
    const path = i === 0 ? 'coveredFrom, coveredTo' : `coveredAlso[${i - 1}]`;
    errors.push(`${path}: ${from}–${to} is not a part of the screen's width (percent, 0–100, from below to).`);
  });
  const columns = dashboard.columns;
  const rows = dashboard.rows;
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns! < 1 || rows! < 1) {
    errors.push('columns, rows: whole numbers of 1 or more.');
    return errors;
  }
  if (!Array.isArray(dashboard.pages) || dashboard.pages.length === 0) {
    errors.push('pages: a dashboard needs at least one page.');
    return errors;
  }
  const widgetIds = new Set<string>();
  dashboard.pages.forEach((page, p) => {
    const pagePath = `pages[${p}]`;
    if (!Array.isArray(page?.widgets)) {
      errors.push(`${pagePath}.widgets: must be a list.`);
      return;
    }
    const taken = new Map<string, string>();
    page.widgets.forEach((widget, w) => {
      const path = `${pagePath}.widgets[${w}]`;
      if (typeof widget?.id !== 'string' || !ID.test(widget.id)) {
        errors.push(`${path}.id: '${String(widget?.id)}' is not a valid id (lowercase letters, digits, '-' and '_', up to 64 characters).`);
        return;
      }
      if (widgetIds.has(widget.id)) {
        errors.push(`${path}.id: '${widget.id}' is used by another widget; widget ids are unique in the whole dashboard.`);
        return;
      }
      widgetIds.add(widget.id);
      const position = widget.position;
      if (!position) return; // placed in the next free cell
      if (position.row < 0 || position.column < 0 || position.rowSpan < 1 || position.columnSpan < 1) {
        errors.push(`${path}: position needs row and column of 0 or more and spans of 1 or more.`);
        return;
      }
      if (position.column + position.columnSpan > columns!) {
        errors.push(`${path}: position reaches column ${position.column + position.columnSpan - 1}, but the dashboard has ${columns} columns (0–${columns! - 1}).`);
        return;
      }
      if (position.row + position.rowSpan > rows!) {
        errors.push(`${path}: position reaches row ${position.row + position.rowSpan - 1}, but the dashboard has ${rows} rows (0–${rows! - 1}).`);
        return;
      }
      for (let row = position.row; row < position.row + position.rowSpan; row++) {
        for (let column = position.column; column < position.column + position.columnSpan; column++) {
          const other = taken.get(`${row},${column}`);
          if (other) {
            errors.push(`${pagePath}: widgets '${other}' and '${widget.id}' both cover row ${row}, column ${column}.`);
            return;
          }
        }
      }
      for (let row = position.row; row < position.row + position.rowSpan; row++) {
        for (let column = position.column; column < position.column + position.columnSpan; column++) taken.set(`${row},${column}`, widget.id);
      }
    });
  });
  return errors;
}
