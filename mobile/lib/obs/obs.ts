/**
 * OBS on the PC (DeskDash.Core ObsProvider, the data key obs.now), checked, and how a card of any size shows it: the stream
 * and the recording as two buttons, the scenes and the sounds to mute as more of them. No React here: tested under Node (obs.test.ts).
 */
import type { JsonValue } from '../protocol/types';
import { lineOf, type Room } from '../rates/rate-card.ts';

/** The data key with all of it. */
export const OBS_KEY = 'obs.now';

export type OutputName = 'record' | 'stream';

export interface ObsOutput {
  active: boolean;
  /** A paused recording, or a stream that is connecting again. */
  halted: boolean;
  seconds: number;
}

/** A source with sound. */
export interface ObsSound {
  name: string;
  muted: boolean;
  /** A microphone, rather than something that plays. */
  mic: boolean;
}

export type ObsState =
  | { state: 'ready'; record: ObsOutput; stream: ObsOutput; scene: string | null; scenes: string[]; sounds: ObsSound[] }
  /** OBS does not run; app: the id that apps.open starts it with, when it is among the apps of the PC. */
  | { state: 'off'; app: string | null }
  /** Something to do on the PC first; the message says what. */
  | { state: 'setup'; message: string };

type JsonObject = { [key: string]: JsonValue };
const isObject = (value: JsonValue | undefined): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The state from a data value; null when there is none yet or it is none this app knows. */
export function readObs(value: JsonValue | undefined): ObsState | null {
  if (!isObject(value)) return null;
  if (value.state === 'off') return { state: 'off', app: typeof value.app === 'string' ? value.app : null };
  if (value.state === 'setup') return { state: 'setup', message: typeof value.message === 'string' ? value.message : 'Set up OBS in DeskDash on the PC' };
  if (value.state !== 'ready') return null;
  const output = (part: JsonValue | undefined, halted: string): ObsOutput => {
    const from = isObject(part) ? part : {};
    return { active: from.active === true, halted: from[halted] === true, seconds: typeof from.seconds === 'number' ? Math.max(0, Math.floor(from.seconds)) : 0 };
  };
  return {
    state: 'ready',
    record: output(value.record, 'paused'),
    stream: output(value.stream, 'reconnecting'),
    scene: typeof value.scene === 'string' ? value.scene : null,
    scenes: Array.isArray(value.scenes) ? value.scenes.filter(name => typeof name === 'string') : [],
    // Left out by a server older than the app.
    sounds: Array.isArray(value.sounds)
      ? value.sounds.flatMap(sound => (isObject(sound) && typeof sound.name === 'string' ? [{ name: sound.name, muted: sound.muted === true, mic: sound.mic === true }] : []))
      : [],
  };
}

/** 65 → "1:05", 3725 → "1:02:05". */
export function obsTime(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

/** What a button says; wanted: what was asked for and has not happened yet. */
export function outputLabel(name: OutputName, output: ObsOutput, wanted: boolean | null): string {
  if (wanted !== null && wanted !== output.active) return wanted ? 'Starting…' : 'Stopping…';
  if (name === 'record') return !output.active ? 'Record' : output.halted ? 'Paused' : 'Recording';
  return !output.active ? 'Go live' : output.halted ? 'Reconnecting' : 'Live';
}

export const OBS_GAP = 6;
/** The smallest button a finger finds. */
export const MIN_BUTTON = 42;
/** Scenes are many and side by side, so a little lower. */
export const MIN_SCENE = { width: 64, height: 34 } as const;
const MAX_SCENE_HEIGHT = 56;
/** A button of the stream or the recording takes this part of the height, or of the width beside the scenes. */
const SHARE = 0.4;
const MAX_BUTTON_HEIGHT = 84;
const BESIDE = { least: 100, most: 190 } as const;
/** A scene button this wide has its name in full, mostly. */
const GOOD_SCENE_WIDTH = 130;
const GOOD_SCENE_HEIGHT = 44;

/** So many scenes come before the sounds; fewer when there are no more. */
const SCENES_FIRST = 8;

export interface ObsCells {
  columns: number;
  rows: number;
  size: Room;
}

export interface ObsCard {
  /** How many of the buttons fit: with one, the first. */
  outputs: number;
  /** Beside each other, or under each other. */
  outputsIn: 'row' | 'column';
  button: Room;
  /** Where the scenes are; none: no room, or none wanted. */
  scenesAt: 'under' | 'beside' | 'none';
  columns: number;
  rows: number;
  scene: Room;
  /** The sounds, in rows of their own under all the rest; undefined: no room, or none wanted. */
  sounds: ObsCells | undefined;
}

const fits = (size: number, least: number) => Math.max(0, Math.floor((size + OBS_GAP) / (least + OBS_GAP)));
const part = (size: number, count: number) => Math.floor((size - OBS_GAP * (count - 1)) / count);
const between = (least: number, n: number, most: number) => Math.floor(Math.min(most, Math.max(least, n)));

/**
 * How the buttons (none to two), `scenes` scenes and `sounds` sounds fill a card. The sounds come last: only where the
 * buttons and the scenes, or many of them, have their room without theirs. A bigger card never shows less (tested).
 */
export function obsCard(room: Room, outputs: number, scenes: number, sounds = 0): ObsCard {
  if (outputs + scenes === 0) {
    const places = Math.min(sounds, fits(room.width, MIN_SCENE.width) * fits(room.height, MIN_SCENE.height));
    const cells = gridOf(room, places);
    const alone = { outputs: 0, outputsIn: 'row', button: NOTHING, scenesAt: 'none', columns: 0, rows: 0, scene: NOTHING } as const;
    return { ...alone, sounds: cells && cellsOf(cells) };
  }
  const all = mainCard(room, outputs, scenes);
  const columns = Math.min(sounds, fits(room.width, MIN_SCENE.width));
  // One place of several sounds would only be the button to the next ones.
  if (columns < Math.min(2, sounds) || columns === 0) return all;
  for (let rows = Math.ceil(sounds / columns); rows > 0; rows--) {
    for (const cell of [GOOD_SCENE_HEIGHT, MIN_SCENE.height]) {
      const rest = { width: room.width, height: room.height - rows * (cell + OBS_GAP) };
      if (rest.height < (outputs > 0 ? MIN_BUTTON : MIN_SCENE.height)) continue;
      const card = mainCard(rest, outputs, scenes);
      if (card.outputs < all.outputs || card.columns * card.rows < Math.min(scenes, SCENES_FIRST)) continue;
      return { ...card, sounds: { columns, rows, size: { width: part(room.width, columns), height: cell } } };
    }
  }
  return all;
}

const NOTHING: Room = { width: 0, height: 0 };
const cellsOf = (grid: Grid): ObsCells => ({ columns: grid.columns, rows: grid.rows, size: { width: grid.width, height: Math.min(grid.height, MAX_SCENE_HEIGHT) } });

/**
 * The buttons and the scenes: as many scenes as fit, under the buttons or beside them. When not all fit, one place is for
 * the button to the next ones (pageOf).
 */
function mainCard({ width, height }: Room, outputs: number, scenes: number): ObsCard {
  if (outputs === 0) {
    const grid = gridOf({ width, height }, Math.min(scenes, fits(width, MIN_SCENE.width) * fits(height, MIN_SCENE.height)));
    const cells = grid ? cellsOf(grid) : { columns: 0, rows: 0, size: NOTHING };
    return { outputs: 0, outputsIn: 'row', button: NOTHING, scenesAt: grid ? 'under' : 'none', columns: cells.columns, rows: cells.rows, scene: cells.size, sounds: undefined };
  }
  const beside = width >= outputs * MIN_BUTTON + OBS_GAP * (outputs - 1);
  const above = height >= outputs * MIN_BUTTON + OBS_GAP * (outputs - 1);
  const shown = beside || above ? outputs : 1;
  const alone: ObsCard = {
    outputs: shown,
    outputsIn: shown === 1 || (beside && (!above || width >= height)) ? 'row' : 'column',
    button: { width, height },
    scenesAt: 'none',
    columns: 0,
    rows: 0,
    scene: NOTHING,
    sounds: undefined,
  };
  alone.button = alone.outputsIn === 'row' ? { width: part(width, shown), height } : { width, height: part(height, shown) };
  if (scenes === 0) return alone;

  const options: { card: ObsCard; room: Room; places: number }[] = [];
  const add = (card: Pick<ObsCard, 'outputsIn' | 'button' | 'scenesAt'>, room: Room) => {
    const places = Math.min(fits(room.width, MIN_SCENE.width) * fits(room.height, MIN_SCENE.height), scenes);
    // One place of several scenes would only be the button to the next ones.
    if (places >= Math.min(2, scenes)) options.push({ card: { ...alone, ...card }, room, places });
  };
  // On top, the buttons in a row or, on a narrow card, under each other.
  const top = between(MIN_BUTTON, height * SHARE, MAX_BUTTON_HEIGHT);
  if (beside || shown === 1) add({ outputsIn: 'row', button: { width: part(width, shown), height: top }, scenesAt: 'under' }, { width, height: height - top - OBS_GAP });
  else {
    const both = shown * MIN_BUTTON + OBS_GAP * (shown - 1);
    add({ outputsIn: 'column', button: { width, height: MIN_BUTTON }, scenesAt: 'under' }, { width, height: height - both - OBS_GAP });
  }
  // At the left, under each other.
  if (above || shown === 1) {
    const left = between(BESIDE.least, width * SHARE, BESIDE.most);
    add({ outputsIn: 'column', button: { width: left, height: part(height, shown) }, scenesAt: 'beside' }, { width: width - left - OBS_GAP, height });
  }

  const ways = options.map(option => {
    const grid = gridOf(option.room, option.places)!;
    return { ...option, grid, looks: looksOf(grid) };
  });
  const best = ways.reduce<(typeof ways)[number] | undefined>((a, b) => (!a || b.places > a.places || (b.places === a.places && b.looks > a.looks) ? b : a), undefined);
  if (!best) return alone;

  const scene = { width: best.grid.width, height: Math.min(best.grid.height, MAX_SCENE_HEIGHT) };
  const card: ObsCard = { ...best.card, columns: best.grid.columns, rows: best.grid.rows, scene };
  // Room the scenes do not need goes to the buttons over them.
  if (card.scenesAt === 'under' && card.outputsIn === 'row') {
    const left = height - OBS_GAP - (scene.height * card.rows + OBS_GAP * (card.rows - 1));
    card.button = { ...card.button, height: between(card.button.height, left, MAX_BUTTON_HEIGHT) };
  }
  return card;
}

interface Grid extends Room {
  columns: number;
  rows: number;
  empty: number;
}

/** `places` in the columns that make them the easiest to read. */
function gridOf(room: Room, places: number): Grid | undefined {
  const rowsMost = fits(room.height, MIN_SCENE.height);
  let best: Grid | undefined;
  for (let columns = 1; columns <= Math.min(places, fits(room.width, MIN_SCENE.width)); columns++) {
    const rows = Math.ceil(places / columns);
    if (rows > rowsMost) continue;
    const grid = { columns, rows, empty: columns * rows - places, width: part(room.width, columns), height: part(room.height, rows) };
    if (!best || looksOf(grid) > looksOf(best)) best = grid;
  }
  return best;
}

const looksOf = (grid: Grid) => Math.min(grid.width / GOOD_SCENE_WIDTH, 1) + Math.min(grid.height / GOOD_SCENE_HEIGHT, 1) - 0.15 * grid.empty;

/**
 * The names on one page of `places`; more: whether a button to the next ones takes the last place. Page undefined: the one
 * with `first` (the scene on air), else the first. Past the last page it starts again. A single place has only that one name.
 */
export function pageOf(names: readonly string[], places: number, first: string | null, page?: number): { names: string[]; page: number; more: boolean } {
  if (places <= 0) return { names: [], page: 0, more: false };
  if (names.length <= places) return { names: [...names], page: 0, more: false };
  const at = Math.max(0, first === null ? 0 : names.indexOf(first));
  if (places === 1) return { names: [names[at]], page: 0, more: false };
  const size = places - 1;
  const shown = (page ?? Math.floor(at / size)) % Math.ceil(names.length / size);
  return { names: names.slice(shown * size, (shown + 1) * size), page: shown, more: true };
}

/** The button of a running recording made two, with one that pauses it; null: no room for both. */
export function withPause({ width, height }: Room): { in: 'row' | 'column'; main: Room; pause: Room } | null {
  if (width >= 96 + OBS_GAP + MIN_BUTTON) {
    const pause = between(MIN_BUTTON, width * 0.25, 60);
    return { in: 'row', main: { width: width - OBS_GAP - pause, height }, pause: { width: pause, height } };
  }
  if (height >= 60 + OBS_GAP + MIN_BUTTON) return { in: 'column', main: { width, height: height - OBS_GAP - MIN_BUTTON }, pause: { width, height: MIN_BUTTON } };
  return null;
}

export interface ButtonLook {
  /** The sign beside the words, or over them. */
  beside: boolean;
  icon: number;
  /** Font sizes; 0: no room for it. While it runs, the time is there before the label. */
  label: number;
  time: number;
}

/** What fits in a button of the stream or the recording. */
export function buttonLook({ width, height }: Room): ButtonLook {
  const PADDING = 6;
  const inner = { width: width - 2 * PADDING, height: height - 2 * PADDING };
  if (width >= 96 && width > height) {
    const two = inner.height >= lineOf(12) + lineOf(15);
    const big = inner.height >= lineOf(13) + lineOf(20) && width >= 140;
    return { beside: true, icon: between(16, Math.min(inner.height, width * 0.2), 30), label: big ? 13 : 12, time: two ? (big ? 20 : 15) : 0 };
  }
  const label = width >= 64 ? 11 : 10;
  const time = width >= 90 && height >= 90 ? 18 : width >= 64 ? 13 : 11;
  const both = inner.height >= 16 + 4 + lineOf(label) + lineOf(time);
  const texts = both ? lineOf(label) + lineOf(time) : lineOf(Math.max(label, time));
  return { beside: false, icon: between(14, Math.min(inner.height - texts - 4, inner.width * 0.5), 34), label, time: both ? time : 0 };
}
