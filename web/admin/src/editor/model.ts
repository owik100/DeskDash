/**
 * What the layout editor does to a dashboard, without React: pages, widgets, positions, options and profiles.
 * Every function returns a new dashboard and leaves its argument as it was. Tested with node --test.
 *
 * Runtime imports from the phone app use relative paths, not the @protocol alias: node --test does not know the
 * aliases of Vite and TypeScript. The files are the same ones.
 */
import type { CatalogKey, CoveredPlace, Dashboard, DashboardPage, DashboardWidget, HeadWidget, JsonValue, WidgetPosition } from '@protocol/types';

import { CALENDAR_SLOTS, calendarKeysOf } from '../../../../mobile/lib/calendars/agenda.ts';
import { MAX_WIDGET_APPS } from '../../../../mobile/lib/apps/apps.ts';
import { CHANNEL_SLOTS, channelKeysOf } from '../../../../mobile/lib/channels/channel.ts';
import { FEED_SLOTS, feedKeysOf } from '../../../../mobile/lib/feeds/feed.ts';
import { AreaAccents } from '../../../../mobile/constants/theme.ts';
import { airKeyOf, weatherKeyOf } from '../../../../mobile/lib/air/air.ts';
import { widgetStyle } from '../../../../mobile/constants/widget-styles.ts';
import { MAX_COVERED_PLACES, coveredPlaces } from '../../../../mobile/lib/covered-bottom.ts';
import { dashboardGrid, layoutGrid, type DashboardGrid } from '../../../../mobile/lib/grid-layout.ts';
import { DOT_KIND, HeadKinds, MAX_HEAD_WIDGETS, headItems } from '../../../../mobile/lib/protocol/head-kinds.ts';
import { rateKeyOf, ratePairOf, usualSpan } from '../../../../mobile/lib/rates/span.ts';
import {
  WidgetKinds,
  detailPlaceOption,
  findWidgetKind,
  isMadeFor,
  isSteady,
  isAirKey,
  isWeatherKey,
  optionProblem,
  widgetProblems,
  type BindSlot,
  type CellSize,
  type WidgetKind,
  type WidgetOption,
} from '../../../../mobile/lib/protocol/widget-kinds.ts';

/** As the server's DashboardRules. */
export const MAX_PAGES = 15;
export const MAX_WIDGETS_PER_PAGE = 10;

export const PROFILES = [
  { value: 'phone-portrait', label: 'Phone, upright (4 × 8)' },
  { value: 'phone-landscape', label: 'Phone, sideways (8 × 4)' },
] as const;

/** A widget about to be added: everything but its id and position. */
export type NewWidget = Omit<DashboardWidget, 'id' | 'position'>;

export type EditResult = { ok: true; dashboard: Dashboard; id: string } | { ok: false; error: string };

/**
 * What the editor's preview shows: the app while it is built (and while that is being asked), the server's "build the
 * preview" page while it is not, and the simple preview (the widgets as their names, see PhonePreview) when the user
 * turns it on. The simple toggle is offered only while the app is not built (EditorPage).
 */
export type PreviewMode = 'app' | 'build' | 'simple';

export function previewMode(previewBuilt: boolean | undefined, simple: boolean): PreviewMode {
  if (previewBuilt === false) return simple ? 'simple' : 'build';
  return 'app';
}

/** An id the server accepts (a-z, 0-9, - and _, up to 64) made from a name, e.g. "Mój PC" → "moj-pc". */
export function slug(text: string, fallback = 'item'): string {
  const ascii = text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  const id = ascii
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
  return id || fallback;
}

/** The id, or the id with -2, -3... when it is taken. */
export function uniqueId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) return id;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = id.slice(0, 64 - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Widget ids are unique in the whole dashboard. */
export function widgetIds(dashboard: Dashboard): Set<string> {
  return new Set(dashboard.pages.flatMap(p => p.widgets.map(w => w.id)));
}

export function gridOf(dashboard: Dashboard): DashboardGrid {
  return dashboardGrid(dashboard);
}

/** The default grid of a profile. */
export function profileGrid(profile: string): DashboardGrid {
  return dashboardGrid({ profile, columns: 0, rows: 0 });
}

export function newDashboard(name: string, profile: string, takenIds: ReadonlySet<string>): Dashboard {
  const grid = profileGrid(profile);
  return {
    id: uniqueId(slug(name, 'dashboard'), takenIds),
    name: name.trim(),
    profile,
    columns: grid.columns,
    rows: grid.rows,
    // The clock and the device's battery in the top bar from the start; the editor takes them away one by one.
    head: [{ kind: 'clock' }, { kind: 'battery' }],
    pages: [{ id: 'page-1', name: 'Page 1', widgets: [] }],
  };
}

/** The narrowest covered place the editor sets, and the width of a new one, in percent of the screen's width. */
const MIN_COVERED = 1;
const NEW_COVERED = 10;

/** The bottom of the screen covered this high (percent); 0 leaves it out, and its places stay for the next time. */
export function coverBottom(dashboard: Dashboard, percent: number): Dashboard {
  return { ...dashboard, coveredBottom: percent || undefined };
}

/** The first place in fields of its own, the others in a list; what is the default is left out. */
function withCovered(dashboard: Dashboard, [first, ...also]: CoveredPlace[]): Dashboard {
  return {
    ...dashboard,
    coveredFrom: first.from || undefined,
    coveredTo: first.to === 100 ? undefined : first.to,
    coveredAlso: also.length > 0 ? also : undefined,
  };
}

/** A covered place from here (percent of the width), at most up to where it ends. */
export function coverFrom(dashboard: Dashboard, index: number, percent: number): Dashboard {
  return withCovered(
    dashboard,
    coveredPlaces(dashboard).map((p, i) => (i === index ? { ...p, from: Math.max(0, Math.min(percent, p.to - MIN_COVERED)) } : p)),
  );
}

/** A covered place up to here, at least from where it starts. */
export function coverTo(dashboard: Dashboard, index: number, percent: number): Dashboard {
  return withCovered(
    dashboard,
    coveredPlaces(dashboard).map((p, i) => (i === index ? { ...p, to: Math.min(100, Math.max(percent, p.from + MIN_COVERED)) } : p)),
  );
}

/**
 * One more covered place, in the widest room between the others, at the edge of the screen when the room ends there. The
 * whole width covered has no room for one: it turns into two feet at the edges.
 */
export function addCovered(dashboard: Dashboard): Dashboard {
  const places = coveredPlaces(dashboard);
  if (places.length >= MAX_COVERED_PLACES) return dashboard;
  let end = 0;
  let room = { from: 0, to: 0 };
  for (const p of [...places, { from: 100, to: 100 }].sort((a, b) => a.from - b.from)) {
    if (p.from - end > room.to - room.from) room = { from: end, to: p.from };
    end = Math.max(end, p.to);
  }
  const free = room.to - room.from;
  if (free < MIN_COVERED) return withCovered(dashboard, [{ from: 0, to: NEW_COVERED }, { from: 100 - NEW_COVERED, to: 100 }]);
  const width = Math.min(NEW_COVERED, free);
  const from = room.to === 100 ? 100 - width : room.from === 0 ? 0 : room.from + Math.floor((free - width) / 2);
  return withCovered(dashboard, [...places, { from, to: from + width }].sort((a, b) => a.from - b.from));
}

/** The top bar away or always there, as at first; then the key is left out. */
export function hideTopBar(dashboard: Dashboard, hide: boolean): Dashboard {
  return { ...dashboard, hideTopBar: hide || undefined };
}

/** The covered bottom in short, for the editor's bar. */
export function coveredText(dashboard: Dashboard): string {
  if (!dashboard.coveredBottom) return 'Nothing';
  const places = coveredPlaces(dashboard);
  const [{ from, to }] = places;
  const where = places.length > 1 ? `, ${places.length} places` : to - from < 100 ? `, ${from}–${to}%` : '';
  return `${dashboard.coveredBottom}% high${where}`;
}

/** Without this covered place; the last one stays. */
export function removeCovered(dashboard: Dashboard, index: number): Dashboard {
  const places = coveredPlaces(dashboard);
  return places.length > 1 ? withCovered(dashboard, places.filter((_, i) => i !== index)) : dashboard;
}

/** The top bar's mini widgets with the connection dot, in order: what the indexes below count. */
export function headOf(dashboard: Dashboard): HeadWidget[] {
  return headItems(dashboard.head);
}

/** Selection id of the mini widget at this index of `headOf` ('@' cannot start a widget id, so it never clashes with one). */
export function headSelection(index: number): string {
  return '@head:' + index;
}

/** Selection id of what covers the bottom of the screen (CoveredPanel); as above, no widget has it. */
export const COVERED_SELECTION = '@covered';

/** The index in `headOf` that a selection id points at, or undefined for anything else (a widget id, none). */
export function headIndexOf(selected: string | undefined): number | undefined {
  const match = selected === undefined ? null : /^@head:(\d+)$/.exec(selected);
  return match ? Number(match[1]) : undefined;
}

/** The first kind of the app that is not in the top bar yet; undefined when it holds the most, or every kind is there. */
export function nextHeadKind(dashboard: Dashboard): string | undefined {
  const head = headOf(dashboard);
  if (head.length >= MAX_HEAD_WIDGETS) return undefined;
  return HeadKinds.find(k => !head.some(w => w.kind === k.kind))?.kind;
}

/**
 * The dashboard with this in the top bar. A dot in its first place with nothing set is left out, as it is there anyway, and
 * an empty list removes the key, so the file stays as it was without one.
 */
function withHead(dashboard: Dashboard, items: HeadWidget[]): Dashboard {
  const head = items[0]?.kind === DOT_KIND && !items[0].config ? items.slice(1) : items;
  if (head.length === 0) {
    const { head: _old, ...rest } = dashboard;
    return rest;
  }
  // `{ ...dashboard, head }` keeps the key where it was, so an undo compares equal as JSON.
  return { ...dashboard, head };
}

export function addHeadWidget(dashboard: Dashboard, kind: string): Dashboard {
  return withHead(dashboard, [...headOf(dashboard), { kind }]);
}

export function updateHeadWidget(dashboard: Dashboard, index: number, widget: HeadWidget): Dashboard {
  return withHead(dashboard, headOf(dashboard).map((w, i) => (i === index ? widget : w)));
}

/** The dot stays: it can only be turned off while the device is connected (showConnectedDot). */
export function removeHeadWidget(dashboard: Dashboard, index: number): Dashboard {
  return withHead(dashboard, headOf(dashboard).filter((w, i) => i !== index || w.kind === DOT_KIND));
}

/** The dot at this index shown all the time, or only while the device is not connected. */
export function showConnectedDot(dashboard: Dashboard, index: number, show: boolean): Dashboard {
  return updateHeadWidget(dashboard, index, show ? { kind: DOT_KIND } : { kind: DOT_KIND, config: { whenConnected: false } });
}

/** One place left or right; stays as it was at the ends. */
export function moveHeadWidget(dashboard: Dashboard, index: number, delta: -1 | 1): Dashboard {
  const head = headOf(dashboard);
  const target = index + delta;
  if (index < 0 || index >= head.length || target < 0 || target >= head.length) return dashboard;
  [head[index], head[target]] = [head[target], head[index]];
  return withHead(dashboard, head);
}

/** The selection that still makes sense for this dashboard: a widget on some page, a mini widget that exists, or the covered bottom. */
export function selectionAfter(dashboard: Dashboard, selected: string | undefined): string | undefined {
  if (selected === undefined || selected === COVERED_SELECTION) return selected;
  const head = headIndexOf(selected);
  if (head !== undefined) return head < headOf(dashboard).length ? selected : undefined;
  return dashboard.pages.some(p => p.widgets.some(w => w.id === selected)) ? selected : undefined;
}

const position = (row: number, column: number, rowSpan: number, columnSpan: number) => ({
  row,
  column,
  rowSpan,
  columnSpan,
});

/**
 * Every widget with a position, where the phone shows it. Widgets that find no room go to a new page after their
 * own ("Audio 2"). Used when a dashboard is opened, so the editor can show and move every widget.
 */
export function placeAll(dashboard: Dashboard): Dashboard {
  const grid = gridOf(dashboard);
  const pageIds = new Set(dashboard.pages.map(p => p.id));
  const pages: DashboardPage[] = [];

  for (const page of dashboard.pages) {
    let remaining = page.widgets;
    let part = 1;
    do {
      const { placed, hidden } = layoutGrid(remaining, grid.columns, grid.rows);
      const widgets = placed.map(p => ({ ...p.widget, position: position(p.row, p.column, p.rowSpan, p.columnSpan) }));
      if (part === 1) {
        pages.push({ ...page, widgets });
      } else {
        const id = uniqueId(`${page.id}-${part}`, pageIds);
        pageIds.add(id);
        pages.push({ id, name: `${page.name} ${part}`, widgets });
      }
      remaining = placed.length > 0 ? hidden : [];
      part++;
    } while (remaining.length > 0);
  }

  const changed = pages.length !== dashboard.pages.length || pages.some((p, i) => !samePositions(p, dashboard.pages[i]));
  return changed ? { ...dashboard, pages } : dashboard;
}

function samePositions(a: DashboardPage, b: DashboardPage): boolean {
  return (
    a.widgets.length === b.widgets.length &&
    a.widgets.every((w, i) => JSON.stringify(w.position) === JSON.stringify(b.widgets[i].position))
  );
}

/**
 * The dashboard for another screen: the profile's grid, and the widgets of every page placed again in reading order
 * (row by row), keeping their size where it fits. What finds no room goes to a new page.
 */
export function changeProfile(dashboard: Dashboard, profile: string): Dashboard {
  const grid = profileGrid(profile);
  const pages = dashboard.pages.map(page => ({
    ...page,
    widgets: [...page.widgets]
      .sort((a, b) => (a.position?.row ?? 0) - (b.position?.row ?? 0) || (a.position?.column ?? 0) - (b.position?.column ?? 0))
      // A position outside the grid keeps the size but lets the layout choose the place.
      .map(w => ({ ...w, position: position(-1, -1, w.position?.rowSpan ?? 1, w.position?.columnSpan ?? 1) })),
  }));
  return placeAll({ ...dashboard, profile, columns: grid.columns, rows: grid.rows, pages });
}

/** Every free place for a widget of this size, row by row. */
function freeSpots(page: DashboardPage, grid: DashboardGrid, size: CellSize): { row: number; column: number }[] {
  const spots: { row: number; column: number }[] = [];
  const taken = new Set<string>();
  for (const w of page.widgets) {
    const p = w.position;
    if (!p) continue;
    for (let r = p.row; r < p.row + p.rowSpan; r++) {
      for (let c = p.column; c < p.column + p.columnSpan; c++) taken.add(`${r}:${c}`);
    }
  }
  for (let row = 0; row + size.rows <= grid.rows; row++) {
    for (let column = 0; column + size.columns <= grid.columns; column++) {
      let free = true;
      for (let r = row; r < row + size.rows && free; r++) {
        for (let c = column; c < column + size.columns && free; c++) free = !taken.has(`${r}:${c}`);
      }
      if (free) spots.push({ row, column });
    }
  }
  return spots;
}

/** The first free place (row by row) for a widget of this size, or undefined. */
export function freeSpot(page: DashboardPage, grid: DashboardGrid, size: CellSize): { row: number; column: number } | undefined {
  return freeSpots(page, grid, size)[0];
}

/** The usual and the smallest size of a kind on this grid. */
function sizesOf(kindName: string, grid: DashboardGrid): { usual: CellSize; least: CellSize } {
  const kind = findWidgetKind(kindName);
  const fit = (s: CellSize) => ({ columns: Math.min(s.columns, grid.columns), rows: Math.min(s.rows, grid.rows) });
  return kind ? { usual: fit(kind.defaultSize), least: fit(kind.minSize) } : { usual: { columns: 1, rows: 1 }, least: { columns: 1, rows: 1 } };
}

/** A point on the page in cells, not rounded: x in columns, y in rows. */
export interface GridPoint {
  x: number;
  y: number;
}

/**
 * Where a new widget goes when it is dropped at a point: under it, with its middle as near to it as there is room, in its
 * usual size or the biggest smaller one that fits there. Undefined when there is none.
 */
export function dropPlace(page: DashboardPage, grid: DashboardGrid, kind: string, at: GridPoint): WidgetPosition | undefined {
  const { usual, least } = sizesOf(kind, grid);
  // At the very edge, and under the last row beside a covered part, it is still in the cell there.
  const inside = (value: number, count: number) => Math.min(Math.max(value, 0), count - 0.001);
  const [x, y] = [inside(at.x, grid.columns), inside(at.y, grid.rows)];
  const sizes: CellSize[] = [];
  for (let rows = usual.rows; rows >= least.rows; rows--) {
    for (let columns = usual.columns; columns >= least.columns; columns--) sizes.push({ rows, columns });
  }
  sizes.sort((a, b) => b.rows * b.columns - a.rows * a.columns);
  for (const size of sizes) {
    const off = (s: { row: number; column: number }) => Math.hypot(s.column + size.columns / 2 - x, s.row + size.rows / 2 - y);
    const [spot] = freeSpots(page, grid, size)
      .filter(s => x >= s.column && x < s.column + size.columns && y >= s.row && y < s.row + size.rows)
      .sort((a, b) => off(a) - off(b));
    if (spot) return position(spot.row, spot.column, size.rows, size.columns);
  }
  return undefined;
}

function replacePage(dashboard: Dashboard, index: number, page: DashboardPage): Dashboard {
  return { ...dashboard, pages: dashboard.pages.map((p, i) => (i === index ? page : p)) };
}

/**
 * Adds a widget to a page: where it was dropped (dropPlace), else at the first free place, in its default size, or its
 * minimum when that is all there is.
 */
export function addWidget(dashboard: Dashboard, pageIndex: number, widget: NewWidget, at?: GridPoint): EditResult {
  const page = dashboard.pages[pageIndex];
  if (!page) return { ok: false, error: 'No such page.' };
  if (page.widgets.length >= MAX_WIDGETS_PER_PAGE) {
    return { ok: false, error: `A page holds at most ${MAX_WIDGETS_PER_PAGE} widgets; add it to another page.` };
  }

  const grid = gridOf(dashboard);
  const kind = findWidgetKind(widget.kind);
  const { usual, least } = sizesOf(widget.kind, grid);
  const firstFree = () => {
    for (const size of [usual, least]) {
      const spot = freeSpot(page, grid, size);
      if (spot) return position(spot.row, spot.column, size.rows, size.columns);
    }
    return undefined;
  };
  const place = at ? dropPlace(page, grid, widget.kind, at) : firstFree();
  if (place) {
    const base = widget.title?.trim() || widget.bind.value || widget.kind;
    const id = uniqueId(slug(base, widget.kind), widgetIds(dashboard));
    const added = withCity(dashboard, { id, ...widget, position: place });
    return { ok: true, id, dashboard: replacePage(dashboard, pageIndex, { ...page, widgets: [...page.widgets, added] }) };
  }

  const min = least;
  if (at && firstFree()) {
    return { ok: false, error: `No room there for ${kind?.name ?? widget.kind} (at least ${min.columns} × ${min.rows} cells): drop it on a free place.` };
  }
  return {
    ok: false,
    error: `No free space on this page for ${kind?.name ?? widget.kind} (at least ${min.columns} × ${min.rows} cells): make room, or add it to another page.`,
  };
}

export function updateWidget(
  dashboard: Dashboard,
  pageIndex: number,
  id: string,
  change: (widget: DashboardWidget) => DashboardWidget,
): Dashboard {
  const page = dashboard.pages[pageIndex];
  return replacePage(dashboard, pageIndex, { ...page, widgets: page.widgets.map(w => (w.id === id ? change(w) : w)) });
}

export function removeWidget(dashboard: Dashboard, pageIndex: number, id: string): Dashboard {
  const page = dashboard.pages[pageIndex];
  return replacePage(dashboard, pageIndex, { ...page, widgets: page.widgets.filter(w => w.id !== id) });
}

/** Positions from the grid component ({ i: id, x: column, y: row, w, h }); the same dashboard when nothing moved. */
export function moveWidgets(
  dashboard: Dashboard,
  pageIndex: number,
  items: readonly { i: string; x: number; y: number; w: number; h: number }[],
): Dashboard {
  const page = dashboard.pages[pageIndex];
  const byId = new Map(items.map(item => [item.i, item]));
  let moved = false;
  const widgets = page.widgets.map(w => {
    const item = byId.get(w.id);
    if (!item) return w;
    const p = w.position;
    if (p && p.row === item.y && p.column === item.x && p.rowSpan === item.h && p.columnSpan === item.w) return w;
    moved = true;
    return { ...w, position: position(item.y, item.x, item.h, item.w) };
  });
  return moved ? replacePage(dashboard, pageIndex, { ...page, widgets }) : dashboard;
}

/** Sets one option of the widget's config; undefined or the option's default removes it (the file stays short). */
export function setOption(widget: DashboardWidget, name: string, value: JsonValue | undefined): DashboardWidget {
  const option = findWidgetKind(widget.kind)?.options.find(o => o.name === name);
  const config = { ...widget.config };
  const emptyList = Array.isArray(value) && value.length === 0;
  if (value === undefined || value === '' || emptyList || (option && option.default === value)) {
    delete config[name];
  } else {
    config[name] = value;
  }
  const { config: _old, ...rest } = widget;
  return Object.keys(config).length > 0 ? { ...rest, config } : rest;
}

/**
 * The widget as it comes from the list of ready-made widgets for its data (`start`): that title, those options
 * (levels included) and that extra data, else no title, every option at its default and no extra data. Kind, main
 * data, action and place stay; options and extra data of the ready-made form that this kind does not have are left out.
 */
export function resetWidget(widget: DashboardWidget, start?: NewWidget): DashboardWidget {
  const { title: _title, config: _config, ...rest } = widget;
  const kind = findWidgetKind(widget.kind);
  const names = new Set(kind?.options.map(o => o.name) ?? []);
  const config = Object.fromEntries(Object.entries(start?.config ?? {}).filter(([name]) => names.has(name)));
  const slots = new Set(kind?.binds.map(s => s.name) ?? []);
  const kept = Object.entries(widget.bind).filter(([slot]) => !DETAIL_SLOTS.includes(slot));
  const details = Object.entries(start?.bind ?? {}).filter(([slot]) => DETAIL_SLOTS.includes(slot) && slots.has(slot));
  return {
    ...rest,
    bind: Object.fromEntries([...kept, ...details]),
    ...(start?.title ? { title: start.title } : {}),
    ...(Object.keys(config).length > 0 ? { config } : {}),
  };
}

/** The options of the warning levels section: the levels and what happens at them. */
/**
 * The Auto color of a widget as a CSS variable, the one the phone uses (widgets/widget-props.ts widgetAccent): the
 * color of the data's area (CPU, GPU, network...); without one the dashboard style's accent, which in Basic is the text
 * ink (white on dark, see --ink in theme.ts) and in Neon its blue.
 */
export function autoAccent(key: string | undefined, style: string | undefined): string {
  const area = AreaAccents.find(a => a.match(key ?? ''));
  if (area) return area.color.startsWith('#') ? area.color : `var(--${area.color})`;
  return widgetStyle(style).colors?.dark?.accent !== undefined ? 'var(--accent)' : 'var(--ink)';
}

/** A speed (network in bit/s, disk in B/s): no top to fill a ring to, and warning levels mean nothing for it. */
function isSpeed(unit: string | undefined): boolean {
  return unit === 'bit/s' || unit === 'B/s';
}

export const LEVEL_OPTIONS: readonly string[] = ['warning', 'critical', 'blink', 'sound', 'soundAfter'];

/**
 * Options the editor does not show for now (user's decision 2026-12-05): the unit comes from the data, an own one
 * is not needed yet. The phone still reads them from a file, so a hand-set unit keeps working. The name of a weather
 * widget's city goes with the city, so it is not typed. The apps and the shortcuts have a
 * field of their own (AppsFields, ShortcutsFields).
 */
const HIDDEN_OPTIONS = new Set(['unit', 'place', 'apps', 'shortcuts']);

/**
 * Whether the panel shows the option: not the hidden ones; blinking and the sound only with a critical level, the
 * sound's time only when the sound is on, the sound of a limit's message only with the message, a chart's warning lines only with a level; options for numbers only
 * when the data is a number; an option for one unit (the speed's bits or bytes) only for data in it; no levels for a
 * network speed, where a fast download is no problem (user's decision 2026-12-15), nor for the battery (levels warn
 * from a value up, and a low battery is the trouble) or a time in seconds (levels in seconds make no sense to type).
 */
export function optionShown(option: WidgetOption, widget: DashboardWidget, info: CatalogKey | undefined): boolean {
  if (HIDDEN_OPTIONS.has(option.name)) return false;
  if (option.forUnit !== undefined && info?.unit !== option.forUnit) return false;
  const noLevels = isSpeed(info?.unit) || info?.unit === 's' || info?.key.startsWith('battery.') === true;
  if (noLevels && (LEVEL_OPTIONS.includes(option.name) || option.name === 'thresholds')) return false;
  // Data that goes up to its total (disk.c.used, ram.used) is measured from 0 to that total; an own range would only skew it.
  if (info?.maxKey !== undefined && (option.name === 'min' || option.name === 'max')) return false;
  // Levels, chart and sound mean nothing for text or on/off (e.g. a GPU's name) or for steady numbers (ram.total, the
  // volume); unknown data keeps them.
  if (option.numbersOnly && info !== undefined && (info.type !== 'number' || isSteady(info))) return false;
  // A time (uptime) is read as a number: its course over a minute shows nothing (user's decision 2026-12-16).
  if (option.name === 'chart' && info?.unit === 's') return false;
  const c = widget.config;
  // Without calendars it is a plain page of the month or the week.
  if (widget.kind === 'calendar' && ['format', 'where', 'weekStart'].includes(option.name)) {
    const plain = calendarKeysOf(widget.bind).length === 0;
    return option.name === 'weekStart' ? plain || c?.look === 'month' || c?.look === 'week' : !plain;
  }
  if (option.name === 'blink' || option.name === 'sound') return c?.critical !== undefined;
  if (option.name === 'thresholds') return c?.warning !== undefined || c?.critical !== undefined;
  // Hands have no 24 hours; the rings have the time in digits in the middle.
  if (option.name === 'format') return !['numbers', 'bars', 'minimal'].includes(String(c?.face));
  if (option.name === 'span') return c?.chart !== false;
  if (option.name === 'rotate') return (widget.kind === 'channel' ? channelKeysOf : feedKeysOf)(widget.bind).length > 1;
  // Without a chart the change is of the last day anyway.
  if (option.name === 'changeOver') return c?.chart !== false && c?.change !== false;
  if (option.name === 'dateFormat') return c?.date !== false;
  // Which picture a reminder has, and whether the weather's moves, only while it shows one.
  if (option.name === 'picture' || option.name === 'motion') return c?.art !== false;
  if (option.name === 'alertSound') return c?.alert !== undefined && c.alert !== 'none';
  if (option.name === 'soundAfter') return c?.critical !== undefined && c?.sound === true;
  return true;
}

/**
 * The option as this widget has it: a rate's chart names its usual span (30 days of a currency, 7 of a cryptocurrency) in
 * place of the same choice, and a currency, with one rate a day, has no 24 hours. A calendar widget without calendars has no list.
 */
export function optionFor(option: WidgetOption, widget: DashboardWidget): WidgetOption {
  if (widget.kind === 'calendar' && option.name === 'look' && option.type === 'choice' && calendarKeysOf(widget.bind).length === 0) {
    return { ...option, default: 'month', help: undefined, choices: option.choices.filter(c => c.value !== 'list') };
  }
  if (widget.kind !== 'rate' || option.name !== 'span' || option.type !== 'choice') return option;
  const coin = ratePairOf(widget.bind.value)?.coin ?? false;
  const usual = option.choices.find(c => c.value === usualSpan(coin))!;
  const others = option.choices.filter(c => c.value !== 'auto' && (c.value !== usual.value || widget.config?.span === usual.value) && (coin || c.value !== '1d'));
  const at = option.choices.filter(c => c.value !== 'auto' && (coin || c.value !== '1d')).indexOf(usual);
  return { ...option, choices: [...others.slice(0, at), { value: 'auto', label: `${usual.label} (usual)` }, ...others.slice(at)] };
}

/**
 * The widget with another base or another currency of its rate. The one that is the other's already changes places with
 * it: a currency has no rate to itself.
 */
export function setRatePair(widget: DashboardWidget, change: { base?: string; quote?: string }): DashboardWidget {
  const pair = ratePairOf(widget.bind.value);
  if (!pair) return widget;
  const next = { ...pair, ...change };
  if (next.base === next.quote) Object.assign(next, { base: pair.quote, quote: pair.base });
  return setBind(widget, 'value', rateKeyOf(next));
}

/** The widget showing the weather or the air of this place, under its name; the place comes with the key of its weather. */
export function setPlace(widget: DashboardWidget, place: { name: string; key: string }): DashboardWidget {
  return setOption(setBind(widget, 'value', widget.kind === 'air' ? airKeyOf(place.key) : place.key), 'place', place.name.slice(0, 60));
}

/** The widget with these news feeds, in this order; more than it can have are left out. */
export function setFeeds(widget: DashboardWidget, keys: readonly string[]): DashboardWidget {
  return FEED_SLOTS.reduce((next, slot, i) => setBind(next, slot, keys[i]), widget);
}

/** The widget with these channels, in this order; more than it can have are left out. */
export function setChannels(widget: DashboardWidget, keys: readonly string[]): DashboardWidget {
  return CHANNEL_SLOTS.reduce((next, slot, i) => setBind(next, slot, keys[i]), widget);
}

/** What a widget can have chosen from a list the PC keeps: the name of the option with their ids. */
export type ItemsName = 'apps' | 'shortcuts';

/** The ids of the apps or shortcuts of a widget, in its order. */
export function itemIdsOf(widget: DashboardWidget, name: ItemsName): string[] {
  const ids = widget.config?.[name];
  return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === 'string'))] : [];
}

/** The widget with these apps or shortcuts, in this order; more than it can have are left out. */
export function setItems(widget: DashboardWidget, name: ItemsName, ids: readonly string[]): DashboardWidget {
  return setOption(widget, name, ids.length > 0 ? [...new Set(ids)].slice(0, MAX_WIDGET_APPS) : undefined);
}

export const appIdsOf = (widget: DashboardWidget): string[] => itemIdsOf(widget, 'apps');

export const setApps = (widget: DashboardWidget, ids: readonly string[]): DashboardWidget => setItems(widget, 'apps', ids);

/** The widget with these calendars, in this order; more than it can have are left out. */
export function setCalendars(widget: DashboardWidget, keys: readonly string[]): DashboardWidget {
  return CALENDAR_SLOTS.reduce((next, slot, i) => setBind(next, slot, keys[i]), widget);
}

/** A city and the data key of its weather. */
export interface City {
  name: string;
  key: string;
}

/**
 * Other extra data in one of its slots; undefined: none. The weather comes with the name of its city, which goes with
 * it, as do the units once no extra data is the weather (a weather widget keeps its own).
 */
export function setDetail(widget: DashboardWidget, slot: string, key: string | undefined, cityName?: string): DashboardWidget {
  const bound = setOption(setBind(widget, slot, key), detailPlaceOption(slot), isWeatherKey(key) ? cityName?.slice(0, 60) : undefined);
  return bound.kind === 'weather' || firstWeatherDetail(bound) ? bound : setOption(bound, 'degrees', undefined);
}

/** The first slot of extra data that is the weather; undefined: none is. */
export function firstWeatherDetail(widget: DashboardWidget): string | undefined {
  return DETAIL_SLOTS.find(slot => isWeatherKey(widget.bind[slot]));
}

/**
 * The cities whose weather or air the dashboard shows, in a widget or as extra data, each once: what the choice of a
 * city offers before anything is typed. New extra weather starts with the first.
 */
export function citiesOf(dashboard: Dashboard): City[] {
  const cities = new Map<string, City>();
  for (const widget of dashboard.pages.flatMap(p => p.widgets)) {
    for (const [slot, key] of Object.entries(widget.bind)) {
      const name = widget.config?.[slot === 'value' ? 'place' : detailPlaceOption(slot)];
      const place = isAirKey(key) ? weatherKeyOf(key) : key;
      if (isWeatherKey(place) && typeof name === 'string' && !cities.has(place)) cities.set(place, { name, key: place });
    }
  }
  return [...cities.values()];
}

/**
 * New weather or air starts with a city the dashboard already shows, so it is chosen once: the first one that no widget
 * of this kind has yet, else the first. Any other widget, and one that has its city, stays as it is.
 */
function withCity(dashboard: Dashboard, widget: DashboardWidget): DashboardWidget {
  if ((widget.kind !== 'weather' && widget.kind !== 'air') || widget.bind.value) return widget;
  const shown = new Set(dashboard.pages.flatMap(p => p.widgets.filter(w => w.kind === widget.kind).map(w => weatherKeyOf(w.bind.value ?? ''))));
  const cities = citiesOf(dashboard);
  const city = cities.find(c => !shown.has(c.key)) ?? cities[0];
  return city ? setPlace(widget, city) : widget;
}

/** The widget without warning levels: the levels and their blinking and sound leave its config. */
export function withoutLevels(widget: DashboardWidget): DashboardWidget {
  const config = Object.fromEntries(Object.entries(widget.config ?? {}).filter(([name]) => !LEVEL_OPTIONS.includes(name)));
  const { config: _old, ...rest } = widget;
  return Object.keys(config).length > 0 ? { ...rest, config } : rest;
}

/** Sets or clears one slot of the widget's bind. */
export function setBind(widget: DashboardWidget, slot: string, target: string | undefined): DashboardWidget {
  const bind = { ...widget.bind };
  if (target) bind[slot] = target;
  else delete bind[slot];
  return { ...widget, bind };
}

/** What the editor needs to know about a data key. */
export type KeyInfo = Pick<CatalogKey, 'type' | 'constant' | 'setBy' | 'choicesKey' | 'unit'>;

/** The bind slot of a choice widget's list (lib/protocol/widget-kinds.ts). */
const CHOICES_SLOT = 'options';

/**
 * What the catalog puts into a slot for the widget's main data: the action that sets it (setBy) into an action slot,
 * the list it is chosen from (choicesKey) into a choice's list. Undefined when the catalog gives nothing for the slot.
 */
export function catalogBind(slot: BindSlot, info: KeyInfo | undefined): string | undefined {
  if (slot.target === 'action') return info?.setBy;
  if (slot.name === CHOICES_SLOT) return info?.choicesKey;
  return undefined;
}

/** A slot that belongs to the main data (its action, its list of choices): it goes when the data changes. */
const followsData = (slot: BindSlot | undefined) => slot !== undefined && (slot.target === 'action' || slot.name === CHOICES_SLOT);

/**
 * The kinds the widget can turn into and keep its data: every required slot of the kind is filled by a slot of the
 * same name, with data of a type the slot takes (unknown data is let through), or by what the catalog gives for the
 * data (catalogBind: the volume can always become a slider, the audio output a choice); no ring or chart for steady data
 * (ram.total, the volume). Its own kind is always one. For data that is set (setBy) the kinds that set it come first
 * (slider before value for the volume, switch before value for mute).
 */
export function kindChoices(widget: DashboardWidget, infoOf: (key: string) => KeyInfo | undefined): WidgetKind[] {
  const choices = WidgetKinds.filter(kind => kind.kind === widget.kind || kindFits(kind, widget, infoOf));
  if (!(widget.bind.value && infoOf(widget.bind.value)?.setBy)) return choices;
  const sets = (kind: WidgetKind) => kind.binds.some(slot => slot.target === 'action');
  return [...choices.filter(sets), ...choices.filter(kind => !sets(kind))];
}

/** Whether the kind can show the widget's data (see kindChoices). */
function kindFits(kind: WidgetKind, widget: DashboardWidget, infoOf: (key: string) => KeyInfo | undefined): boolean {
  if (kind.device || !kind.binds.some(slot => widget.bind[slot.name])) return false;
  // A kind made for certain data (Now playing for media.now) takes only it, and that data only such a kind.
  const value = widget.bind.value;
  const claimed = value !== undefined && WidgetKinds.some(k => isMadeFor(k, value));
  if (kind.forKeys ? !(value !== undefined && isMadeFor(kind, value)) : claimed) return false;
  const info = value ? infoOf(value) : undefined;
  if (kind.showsChange && (isSteady(info) || info?.unit === 's')) return false;
  // A switch (or another kind that sets) only for data that can be set: on/off that is only shown (plugged in) stays a value.
  if (info !== undefined && info.setBy === undefined && kind.binds.some(slot => slot.target === 'action')) return false;
  // A speed has no top to fill a ring up to (a 1 Gb/s card rarely gets near it), nor a time (uptime): a chart or a number shows it.
  if (kind.kind === 'gauge' && (isSpeed(info?.unit) || info?.unit === 's')) return false;
  return kind.binds.every(slot => {
    const target = widget.bind[slot.name];
    if (!target) return !slot.required || catalogBind(slot, info) !== undefined;
    if (slot.target === 'action') return true;
    const type = infoOf(target)?.type;
    return type === undefined || (slot.types as readonly string[]).includes(type);
  });
}

/** Fills the widget's empty slots with what the catalog gives for its data (catalogBind), where it gives something. */
function withSetter(widget: DashboardWidget, infoOf: (key: string) => KeyInfo | undefined): DashboardWidget {
  const info = widget.bind.value ? infoOf(widget.bind.value) : undefined;
  const filled = (findWidgetKind(widget.kind)?.binds ?? [])
    .filter(slot => !widget.bind[slot.name])
    .flatMap(slot => {
      const target = catalogBind(slot, info);
      return target ? [[slot.name, target] as const] : [];
    });
  return filled.length > 0 ? { ...widget, bind: { ...widget.bind, ...Object.fromEntries(filled) } } : widget;
}

/** Options that belong to the data rather than to the look: its range and its warning levels. */
const DATA_OPTIONS: readonly string[] = ['min', 'max', 'hide', 'pair', ...LEVEL_OPTIONS];

/** Bind slots of a widget's extra data (lib/protocol/widget-kinds.ts). */
const DETAIL_SLOTS: readonly string[] = ['detail1', 'detail2'];

/**
 * Puts other data into the widget's main slot (bind.value) and fits the widget to it, as if the ready-made widget of
 * the new data were added in its place (`ready` gives the ready-made widget of a key):
 * - the kind stays when it can show the new data, else it becomes the ready-made one's (a gauge of cpu.usage turned to
 *   ram.total becomes a value);
 * - the range, the warning levels and the extra data come from the ready-made widget (cpu.usage's 80/95 does not suit
 *   a temperature); the look (color, chart on or off...) stays;
 * - the old action and list of choices go (a slider of the volume must not set the volume for other data); the new
 *   data's (catalogBind) come;
 * - the title follows the data when it was the ready-made one of the old data ("CPU" → "GPU 0"); an own title stays;
 * - id and place stay; when the new kind needs more room it grows as on a change of kind.
 */
export function changeData(
  dashboard: Dashboard,
  pageIndex: number,
  id: string,
  key: string,
  ready: (key: string) => NewWidget | undefined,
  infoOf: (key: string) => KeyInfo | undefined,
): EditResult {
  const widget = dashboard.pages[pageIndex]?.widgets.find(w => w.id === id);
  if (!widget) return { ok: false, error: 'No such widget.' };
  if (widget.bind.value === key) return { ok: true, id, dashboard };
  const before = widget.bind.value ? ready(widget.bind.value) : undefined;
  const next = ready(key);

  // The data, without the old extra data, action and list; the ready-made widget's extra data instead.
  const current = findWidgetKind(widget.kind);
  const ofOldData = (slot: string) => followsData(current?.binds.find(s => s.name === slot));
  const bind = Object.fromEntries(Object.entries(widget.bind).filter(([slot]) => !DETAIL_SLOTS.includes(slot) && !ofOldData(slot)));
  const nextDetails = Object.fromEntries(Object.entries(next?.bind ?? {}).filter(([slot]) => DETAIL_SLOTS.includes(slot)));
  const moved: DashboardWidget = { ...widget, bind: { ...bind, value: key, ...nextDetails } };

  const keepKind = current !== undefined && kindFits(current, moved, infoOf);
  const kindName = keepKind ? widget.kind : (next?.kind ?? 'value');
  const changed = changeKind(updateWidget(dashboard, pageIndex, id, () => moved), pageIndex, id, kindName, infoOf);
  if (!changed.ok) return changed;

  return {
    ok: true,
    id,
    dashboard: updateWidget(changed.dashboard, pageIndex, id, w => {
      // The ready-made data options (all of its options when its kind came too), then the look the user set.
      const fresh = Object.entries(next?.config ?? {}).filter(([name]) => !keepKind || DATA_OPTIONS.includes(name));
      const look = Object.entries(w.config ?? {}).filter(([name]) => !DATA_OPTIONS.includes(name));
      const { config: _config, title, ...rest } = w;
      let fitted: DashboardWidget = rest;
      // Of the ready-made kind: its whole bind (a slider's action too).
      if (next && next.kind === fitted.kind) fitted = { ...fitted, bind: { ...next.bind } };
      for (const [name, value] of [...fresh, ...look]) {
        const option = findWidgetKind(fitted.kind)?.options.find(o => o.name === name);
        if (option && optionProblem(option, value) === undefined) fitted = setOption(fitted, name, value);
      }
      const ownTitle = (title ?? '') !== (before?.title ?? '');
      const newTitle = ownTitle ? title : next?.title;
      fitted = withSetter(fitted, infoOf);
      return newTitle !== undefined ? { ...fitted, title: newTitle } : fitted;
    }),
  };
}

/**
 * Turns the widget into another kind: the same id, title and data (the slots the new kind has), and the options both
 * kinds have that the user set; the rest takes the new kind's defaults (a gauge's 0–100 % is a chart's default for
 * percentages too, so nothing gets written in). An action or list the new kind needs comes from the catalog
 * (catalogBind: a value of the volume turned into a slider sets the volume). When it is too small for the new kind it grows in place, or moves
 * to the first free place of the new kind's minimum size.
 */
export function changeKind(
  dashboard: Dashboard,
  pageIndex: number,
  id: string,
  kindName: string,
  infoOf: (key: string) => KeyInfo | undefined = () => undefined,
): EditResult {
  const page = dashboard.pages[pageIndex];
  const widget = page?.widgets.find(w => w.id === id);
  const kind = findWidgetKind(kindName);
  if (!widget || !kind) return { ok: false, error: 'No such widget or kind.' };
  if (widget.kind === kind.kind) return { ok: true, id, dashboard };

  const before = findWidgetKind(widget.kind);
  const bind = Object.fromEntries(kind.binds.filter(s => widget.bind[s.name]).map(s => [s.name, widget.bind[s.name]]));
  const { config: _config, ...rest } = widget;
  let changed: DashboardWidget = withSetter({ ...rest, kind: kind.kind, bind }, infoOf);
  for (const option of kind.options) {
    const old = before?.options.find(o => o.name === option.name && o.type === option.type);
    if (!old) continue;
    const value = widget.config?.[option.name];
    if (value !== undefined && optionProblem(option, value) === undefined) changed = setOption(changed, option.name, value);
  }
  // The city's name and the units of extra weather, which are no options of the kinds.
  if (firstWeatherDetail(changed)) {
    for (const name of [...DETAIL_SLOTS.filter(slot => isWeatherKey(changed.bind[slot])).map(detailPlaceOption), 'degrees']) {
      changed = setOption(changed, name, widget.config?.[name]);
    }
  }

  const grid = gridOf(dashboard);
  const min = { columns: Math.min(kind.minSize.columns, grid.columns), rows: Math.min(kind.minSize.rows, grid.rows) };
  const others = page.widgets.filter(w => w.id !== id);
  const p = widget.position;
  if (p && (p.columnSpan < min.columns || p.rowSpan < min.rows)) {
    const columns = Math.max(p.columnSpan, min.columns);
    const rows = Math.max(p.rowSpan, min.rows);
    const grown = position(Math.min(p.row, grid.rows - rows), Math.min(p.column, grid.columns - columns), rows, columns);
    if (cellsFree(others, grown)) {
      changed = { ...changed, position: grown };
    } else {
      const spot = freeSpot({ ...page, widgets: others }, grid, min);
      if (!spot) {
        return {
          ok: false,
          error: `No room for a ${kind.name} on this page (at least ${min.columns} × ${min.rows} cells): make room first.`,
        };
      }
      changed = { ...changed, position: position(spot.row, spot.column, min.rows, min.columns) };
    }
  }
  return { ok: true, id, dashboard: updateWidget(dashboard, pageIndex, id, () => changed) };
}

/** Whether no widget covers any cell of the area. */
function cellsFree(widgets: readonly DashboardWidget[], area: NonNullable<DashboardWidget['position']>): boolean {
  return widgets.every(w => {
    const p = w.position;
    if (!p) return true;
    return (
      p.row >= area.row + area.rowSpan ||
      area.row >= p.row + p.rowSpan ||
      p.column >= area.column + area.columnSpan ||
      area.column >= p.column + p.columnSpan
    );
  });
}

/** The title shown on the card, as typed (the phone trims it); empty: no title on the card. */
export function setTitle(widget: DashboardWidget, title: string): DashboardWidget {
  return { ...widget, title };
}

// Pages

export function addPage(dashboard: Dashboard): EditResult {
  if (dashboard.pages.length >= MAX_PAGES) return { ok: false, error: `A dashboard has at most ${MAX_PAGES} pages.` };
  const ids = new Set(dashboard.pages.map(p => p.id));
  const names = new Set(dashboard.pages.map(p => p.name));
  let n = dashboard.pages.length + 1;
  while (names.has(`Page ${n}`)) n++;
  const name = `Page ${n}`;
  const id = uniqueId(slug(name, 'page'), ids);
  return { ok: true, id, dashboard: { ...dashboard, pages: [...dashboard.pages, { id, name, widgets: [] }] } };
}

export function renamePage(dashboard: Dashboard, index: number, name: string): Dashboard {
  return replacePage(dashboard, index, { ...dashboard.pages[index], name });
}

/** Removes a page; the last one stays (a dashboard needs a page). */
export function removePage(dashboard: Dashboard, index: number): Dashboard {
  if (dashboard.pages.length <= 1) return dashboard;
  return { ...dashboard, pages: dashboard.pages.filter((_, i) => i !== index) };
}

/** Moves a page to another place among them; the ones between shift by one. */
export function movePage(dashboard: Dashboard, from: number, to: number): Dashboard {
  if (to === from || to < 0 || to >= dashboard.pages.length) return dashboard;
  const pages = [...dashboard.pages];
  pages.splice(to, 0, ...pages.splice(from, 1));
  return { ...dashboard, pages };
}

/** Where a page dropped into a gap ends up (gap 0 is before the first page): its own place going away shifts the later ones. */
export function dropIndex(from: number, gap: number): number {
  return gap > from ? gap - 1 : gap;
}

// Problems

export interface EditorProblem {
  pageIndex?: number;
  widgetId?: string;
  text: string;
}

/** What the phone would not show well, before the server checks the rest on save. */
export function editorProblems(dashboard: Dashboard): EditorProblem[] {
  const problems: EditorProblem[] = [];
  if (!dashboard.name.trim()) problems.push({ text: 'The dashboard needs a name.' });
  if (dashboard.pages.length > MAX_PAGES) problems.push({ text: `At most ${MAX_PAGES} pages; this one has ${dashboard.pages.length}.` });
  dashboard.pages.forEach((page, pageIndex) => {
    if (!page.name.trim()) problems.push({ pageIndex, text: `Page ${pageIndex + 1} needs a name.` });
    if (page.widgets.length > MAX_WIDGETS_PER_PAGE) {
      problems.push({ pageIndex, text: `${page.name}: at most ${MAX_WIDGETS_PER_PAGE} widgets on a page.` });
    }
    for (const widget of page.widgets) {
      for (const text of widgetProblems(widget)) {
        problems.push({ pageIndex, widgetId: widget.id, text: `${page.name} › ${widget.title?.trim() || widget.id}: ${text}` });
      }
    }
  });
  return problems;
}

/** Whether two values are the same JSON (the saved dashboard and the one being edited). */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
