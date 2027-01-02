/**
 * The apps and web pages the PC lets a device open (DeskDash.Core AppsProvider, the data key apps.list), checked, and how
 * a card of any size shows the ones a widget has; keyboard shortcuts fill a card the same way. No React here: tested under Node (apps.test.ts).
 */
import type { PaletteName } from '../../constants/theme.ts';
import type { JsonValue } from '../protocol/types';
import { lineOf, type Room } from '../rates/rate-card.ts';

/** The data key with all of them; a widget picks some by id. */
export const APPS_KEY = 'apps.list';

/** The most apps one widget can have. */
export const MAX_WIDGET_APPS = 12;

export interface PcApp {
  id: string;
  name: string;
  /** A web page, opened in the browser of the PC. */
  web: boolean;
  /** The icon's id for /api/apps/icon/{id}; null: it has none. */
  icon: string | null;
  running: boolean;
}

/** The apps from a data value; null when there is none yet or the value is not a list. */
export function readApps(value: JsonValue | undefined): PcApp[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap(item => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return [];
    const { id, name, kind, icon, running } = item;
    if (typeof id !== 'string' || typeof name !== 'string') return [];
    return [{ id, name, web: kind === 'web', icon: typeof icon === 'string' ? icon : null, running: running === true }];
  });
}

/** The apps (or the shortcuts) of a widget in its order; one taken off the PC's list is left out. */
export function appsOf<T extends { id: string }>(all: readonly T[], ids: readonly string[]): T[] {
  return ids.flatMap(id => all.find(app => app.id === id) ?? []);
}

/** Where the phone gets an icon: the server's /api/apps/icon/{id}. Undefined without one. */
export function appIconUri(serverUrl: string, icon: string | null): string | undefined {
  return icon === null ? undefined : `${serverUrl.replace(/\/+$/, '')}/api/apps/icon/${encodeURIComponent(icon)}`;
}

/** What stands for an app without an icon: the first letter or digit of its name. */
export function letterOf(name: string): string {
  return (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '?').toUpperCase();
}

const TILE_COLORS: readonly PaletteName[] = ['iris', 'sky', 'jade', 'violet', 'clay', 'teal', 'orchid', 'lime'];

/** The color of the tile with that letter: always the same for an app, so it is found by it too. */
export function tileColor(id: string): PaletteName {
  let sum = 0;
  for (const char of id) sum = (sum * 33 + char.charCodeAt(0)) % 65_521;
  return TILE_COLORS[sum % TILE_COLORS.length];
}

/** Between two apps, both ways. */
export const APP_GAP = 4;
/** The smallest place of an app a finger finds. */
export const MIN_CELL = 42;
/** Between the icon and the name under it, or beside it. */
export const NAME_GAP = 3;
export const BESIDE_GAP = 8;
/** With a smaller icon than this a name is not worth its room. */
const MIN_NAMED_ICON = 26;
const MIN_NAME_UNDER = 52;
const MIN_NAME_BESIDE = 72;
const MAX_ICON = 64;
/** The icon does not touch the edge of its place, which shows when it is pressed. */
const EDGE = 4;
const SMALL_FONT = 11;
const FONT = 13;
/** So much smaller icons (px) are worth one empty place less. */
const EMPTY_PLACE = 4;
/** From this icon the name is in the bigger font. */
const BIG_ICON = 44;

export interface AppsCard {
  /** How many of the apps fit, from the first. */
  shown: number;
  columns: number;
  rows: number;
  /** The place of one app. */
  cellWidth: number;
  cellHeight: number;
  icon: number;
  /** Where the name is; none: only the icon. */
  name: 'under' | 'beside' | 'none';
  font: number;
}

/**
 * How `count` apps fill a card: all of them when each gets a place for a finger, else as many as fit; in the columns that
 * make the icons the biggest, with names when they can be read.
 */
export function appsCard({ width, height }: Room, count: number, names: boolean): AppsCard {
  const most = (size: number) => Math.max(1, Math.floor((size + APP_GAP) / (MIN_CELL + APP_GAP)));
  const maxColumns = most(width);
  const maxRows = most(height);
  const shown = Math.min(count, MAX_WIDGET_APPS, maxColumns * maxRows);
  let best: AppsCard | undefined;
  for (let columns = 1; columns <= Math.min(maxColumns, Math.max(1, shown)); columns++) {
    const rows = Math.max(1, Math.ceil(shown / columns));
    if (rows > maxRows) continue;
    const cellWidth = Math.floor((width - APP_GAP * (columns - 1)) / columns);
    const cellHeight = Math.floor((height - APP_GAP * (rows - 1)) / rows);
    const cell = { shown, columns, rows, cellWidth, cellHeight };
    const candidates: AppsCard[] = [
      { ...cell, icon: Math.max(16, Math.min(cellWidth - EDGE, cellHeight - EDGE, MAX_ICON)), name: 'none', font: SMALL_FONT },
    ];
    if (names && cellWidth >= MIN_NAME_UNDER) {
      const icon = Math.min(cellWidth - EDGE, cellHeight - lineOf(SMALL_FONT) - NAME_GAP, MAX_ICON);
      const big = icon >= BIG_ICON;
      candidates.push({ ...cell, icon: big ? icon - (lineOf(FONT) - lineOf(SMALL_FONT)) : icon, name: 'under', font: big ? FONT : SMALL_FONT });
    }
    if (names) {
      candidates.push({ ...cell, icon: Math.min(cellHeight - EDGE, cellWidth - BESIDE_GAP - MIN_NAME_BESIDE - EDGE, MAX_ICON), name: 'beside', font: FONT });
    }
    for (const card of candidates) {
      if (card.name !== 'none' && card.icon < MIN_NAMED_ICON) continue;
      if (!best || better(card, best)) best = card;
    }
  }
  return best!;
}

/** With names before without; then the bigger icons, a little smaller ones when they leave no places empty. */
function better(a: AppsCard, b: AppsCard): boolean {
  const named = (card: AppsCard) => (card.name === 'none' ? 0 : 1);
  const looks = (card: AppsCard) => card.icon - EMPTY_PLACE * (card.columns * card.rows - card.shown);
  return named(a) !== named(b) ? named(a) > named(b) : looks(a) > looks(b);
}

/** The apps in rows, as the card shows them. */
export function rowsOf<T>(items: readonly T[], card: Pick<AppsCard, 'shown' | 'columns'>): T[][] {
  const shown = items.slice(0, card.shown);
  return Array.from({ length: Math.ceil(shown.length / card.columns) }, (_, i) => shown.slice(i * card.columns, (i + 1) * card.columns));
}
