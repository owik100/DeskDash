import type { ThemeTokens } from '../constants/theme.ts';
import type { CatalogKey, DashboardWidget, DataValue, JsonValue, WidgetStatus } from './protocol/types';
import { isPaletteName, isWidgetColor, optionBoolean, optionNumber, optionString } from './protocol/widget-kinds.ts';

// Small pure helpers of the widgets. No React here: tested under Node (widget-logic.test.ts).

/** The title on the card: the widget's own; none when it is empty or left out (the value gets the room). */
export function widgetTitle(title: string | undefined): string | undefined {
  return title?.trim() || undefined;
}

/** A name for screen readers and the choice sheet: the title, or the data key when the card shows none. */
export function widgetName(title: string | undefined, key: string): string {
  return title?.trim() || key;
}

/**
 * A number for display at the data's precision from the catalog (at most 2), always with that many decimals so its
 * width does not jump (11.6 → 12.0 → 11.8). Unknown precision: up to 1 decimal, none for whole numbers.
 */
export function formatNumber(value: number, precision?: number): string {
  if (precision === undefined) return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
  return value.toFixed(Math.max(0, Math.min(precision, 2)));
}

/** The line of extra data at the bottom of a card: its height (with the space above it) and the least width. */
export const DETAILS_HEIGHT = 18;
export const DETAILS_FROM = 110;

/** The extra data a widget shows in small text (bind detail1, detail2), in that order. */
export function widgetDetails(widget: DashboardWidget): string[] {
  return ['detail1', 'detail2'].map(slot => widget.bind[slot]).filter((key): key is string => !!key);
}

/**
 * A detail's label: the key without the part it shares with the widget's main key, so cpu.temp on a cpu.usage
 * widget is "TEMP" and gpu.0.temp there is "GPU 0 TEMP". Always keeps the key's last part.
 */
export function detailLabel(mainKey: string | undefined, key: string): string {
  const words = FLAG_WORDS[key];
  if (words) return words.label;
  const parts = key.split('.');
  const main = mainKey?.split('.') ?? [];
  let shared = 0;
  while (shared < parts.length - 1 && parts[shared] === main[shared]) shared++;
  return parts.slice(shared).join(' ').toUpperCase();
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
const BIT_RATE_UNITS = ['b/s', 'Kb/s', 'Mb/s', 'Gb/s', 'Tb/s'];
const BYTE_RATE_UNITS = ['B/s', 'KB/s', 'MB/s', 'GB/s', 'TB/s'];

/** How a speed in bit/s is shown: bits (Mb/s, as the network card and the internet provider count) or bytes (MB/s). */
export type Rate = 'bits' | 'bytes';

/** The widget's "Speed in" option: bytes only when it says so. */
export function widgetRate(widget: DashboardWidget): Rate {
  return optionString(widget, 'rate') === 'bytes' ? 'bytes' : 'bits';
}

/** A number scaled through units (1536 by 1024 → 1.5 in the second): whole in the first unit, else one decimal, always. */
function scaled(value: number, step: number, units: readonly string[]): { text: string; unit: string } {
  let n = value;
  let i = 0;
  while (Math.abs(n) >= step && i < units.length - 1) {
    n /= step;
    i++;
  }
  // Just under the next unit rounds up to it (999.96 Kb → 1.0 Mb), not to four digits in this one.
  const rounded = i === 0 ? Math.round(n) : Math.round(n * 10) / 10;
  if (Math.abs(rounded) >= step && i < units.length - 1) {
    n /= step;
    i++;
  }
  // Whole in the smallest unit; from the next one up with one decimal, always shown (12.0 GB), so the width does not jump.
  return { text: i === 0 ? String(Math.round(n)) : n.toFixed(1), unit: units[i] };
}

/**
 * A number and the unit to show it with: bytes (unit "B", e.g. ram.used) scaled to KB…TB with one decimal
 * (13314398617 → 12.4 GB), a disk speed (unit "B/s") the same way to KB/s…GB/s; a network speed (unit "bit/s", e.g.
 * net.down) to Kb/s…Gb/s by 1000 (85300000 → 85.3 Mb/s), or with rate "bytes" an eighth of it to KB/s…GB/s by 1024
 * like memory; a time in seconds (unit "s", e.g. system.uptime) as a duration ("3d 4h"); anything else at the data's
 * precision with its own unit. Every widget shows numbers so.
 */
export function numberParts(value: number, unit: string, precision?: number, rate?: Rate): { text: string; unit: string } {
  if (unit === 's') return { text: durationText(value), unit: '' };
  if (unit === 'B') return scaled(value, 1024, BYTE_UNITS);
  if (unit === 'B/s') return scaled(value, 1024, BYTE_RATE_UNITS);
  if (unit === 'bit/s') return rate === 'bytes' ? scaled(value / 8, 1024, BYTE_RATE_UNITS) : scaled(value, 1000, BIT_RATE_UNITS);
  return { text: formatNumber(value, precision), unit };
}

/** Seconds as the two largest parts of a duration: "3d 4h" from a day up, "5h 12m" from an hour, else "42 min". */
export function durationText(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes} min`;
}

/** A number with its unit as one text: "54°C", "54%", but "1200 rpm" and "12.4 GB" (a unit in letters gets a space). */
export function numberText(value: number, unit: string, precision?: number, rate?: Rate): string {
  const parts = numberParts(value, unit, precision, rate);
  if (!parts.unit) return parts.text;
  return /^[A-Za-z]/.test(parts.unit) ? `${parts.text} ${parts.unit}` : `${parts.text}${parts.unit}`;
}

/** On/off data with words of its own in a detail, instead of the key and On/Off. */
const FLAG_WORDS: Record<string, { label: string; on: string; off: string }> = {
  'battery.plugged': { label: 'POWER', on: 'Plugged in', off: 'On battery' },
};

/** On/off data as words: the key's own (FLAG_WORDS, "Plugged in" / "On battery"), else On/Off. */
export function flagText(on: boolean, key?: string): string {
  const words = key === undefined ? undefined : FLAG_WORDS[key];
  return on ? (words?.on ?? 'On') : (words?.off ?? 'Off');
}

/**
 * A detail's value as short text: a number with its unit (bytes as KB…TB), text as is, On/Off (or the key's own words,
 * FLAG_WORDS), — without one.
 */
export function detailText(
  value: DataValue | undefined,
  info: Pick<CatalogKey, 'unit' | 'precision'> | undefined,
  rate?: Rate,
  key?: string,
): string {
  const v = value?.v;
  if (v === undefined || v === null) return '—';
  if (typeof v === 'boolean') return flagText(v, key);
  if (typeof v === 'string') return v;
  // An item such as the audio output { id, name }: its name.
  if (typeof v === 'object') return toOption(v)?.label ?? '—';
  return numberText(v, info?.unit ?? '', info?.precision, rate);
}

/** An item of a list a "select" widget offers: { id, name } from the server, or a plain string or number. */
export interface Option {
  id: string;
  label: string;
}

/** Reads one option: { id, name } (or { value, label }), or a plain string or number; null when it is neither. */
export function toOption(value: JsonValue): Option | null {
  if (typeof value === 'string' || typeof value === 'number') return { id: String(value), label: String(value) };
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const id = value.id ?? value.value;
    const label = value.name ?? value.label ?? id;
    if ((typeof id === 'string' || typeof id === 'number') && (typeof label === 'string' || typeof label === 'number')) {
      return { id: String(id), label: String(label) };
    }
  }
  return null;
}

/** The options of a list value; anything that is not an option is left out. */
export function toOptions(value: JsonValue | undefined): Option[] {
  return Array.isArray(value) ? value.map(toOption).filter((o): o is Option => o !== null) : [];
}

/** A slider position (0-1 along the track) as a value: between min and max, on a multiple of step from min. */
export function sliderValue(share: number, min: number, max: number, step: number): number {
  const clamped = Math.min(1, Math.max(0, share));
  if (clamped === 1) return max; // the end of the track is the maximum, also when the step does not divide the range
  const raw = min + clamped * (max - min);
  const stepped = step > 0 ? min + Math.round((raw - min) / step) * step : raw;
  // Rounding away float noise (0.1 + 0.2), then keeping inside the range (a step that does not divide it).
  return Math.min(max, Math.max(min, Math.round(stepped * 1e6) / 1e6));
}

/**
 * The value after a tap on − (direction -1) or + (1) of a "buttons" widget: by the step from where it is (37 by 5 →
 * 42), kept within the range, without float noise (0.1 + 0.2).
 */
export function stepValue(current: number, direction: 1 | -1, step: number, min: number, max: number): number {
  const next = Math.round((current + direction * step) * 1e6) / 1e6;
  return Math.min(max, Math.max(min, next));
}

/** The gap between a − or + button and the number, each side (px). */
export const BUTTONS_GAP = 6;

/** Holding a − or + button repeats it after this long, then every REPEAT_EVERY_MS. */
export const REPEAT_AFTER_MS = 400;
export const REPEAT_EVERY_MS = 100;

/**
 * Sizes of a "buttons" widget in the card's inner box: the − and + buttons (square, at most 56 px, a quarter of the
 * width so the number keeps half, never taller than the box) and the number's font size, so that `text` (the number
 * with its unit, e.g. "100%") fits between them, at most 40.
 */
export function buttonsLayout(width: number, height: number, text: string): { button: number; numberSize: number } {
  const button = Math.floor(Math.max(16, Math.min(56, height, width / 4)));
  const middle = width - 2 * button - 2 * BUTTONS_GAP;
  // Tabular digits are about 0.6 of the font size wide.
  const byWidth = middle / (Math.max(1, text.length) * 0.6);
  return { button, numberSize: Math.floor(Math.max(10, Math.min(40, height * 0.8, byWidth))) };
}

/** A chart range around the readings, with some room above and below, for values without fixed bounds. */
export function autoRange(values: readonly number[], minSpan = 4): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 100 };
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < minSpan) {
    const middle = (high + low) / 2;
    low = middle - minSpan / 2;
    high = middle + minSpan / 2;
  }
  const room = (high - low) * 0.15;
  return { min: low - room, max: high + room };
}

/**
 * The range of the data when the widget sets none: 0 up to its upper bound's value when the catalog names one (ram.used
 * up to ram.total, given as total), 0–100 for percentages and temperatures, else none and the chart follows its
 * readings. Undefined too while the upper bound has no value yet.
 */
export function dataRange(
  info: Pick<CatalogKey, 'unit' | 'maxKey'> | undefined,
  total?: DataValue,
): { min: number; max: number } | undefined {
  if (info?.maxKey) return typeof total?.v === 'number' && total.v > 0 ? { min: 0, max: total.v } : undefined;
  return info?.unit === '%' || info?.unit === '°C' ? { min: 0, max: 100 } : undefined;
}

/**
 * A chart's automatic range: around the readings and, when its warning lines are shown, stretched to the warning and
 * critical levels so the lines are always in view. Before the first reading: 0–100, as autoRange.
 */
export function chartAutoRange(
  values: readonly number[],
  levels: Levels | undefined,
  withLevels: boolean,
): { min: number; max: number } {
  if (!withLevels || !levels || values.length === 0) return autoRange(values);
  const marks = [levels.warning, levels.critical].filter((v): v is number => v !== undefined && Number.isFinite(v));
  return autoRange([...values, ...marks]);
}

export interface Throttled<T> {
  (value: T): void;
  /** Sends what is still waiting, now. */
  flush(): void;
  /** Drops what is still waiting. */
  cancel(): void;
}

/**
 * Calls `send` at most once per `ms`: the first value at once, then the newest one at the end of each interval
 * (values in between are dropped). For a slider: the PC follows the finger without a request per pixel.
 */
export function throttle<T>(send: (value: T) => void, ms: number): Throttled<T> {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { value: T } | undefined;

  const run = (value: T) => {
    last = Date.now();
    send(value);
  };
  const fire = () => {
    timer = undefined;
    const next = waiting;
    waiting = undefined;
    if (next) run(next.value);
  };

  const call = ((value: T) => {
    const wait = ms - (Date.now() - last);
    if (wait <= 0 && timer === undefined) {
      run(value);
      return;
    }
    waiting = { value };
    if (timer === undefined) timer = setTimeout(fire, Math.max(0, wait));
  }) as Throttled<T>;

  call.flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    fire();
  };
  call.cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    waiting = undefined;
  };
  return call;
}

/** A color from the server or a widget option in the theme: a palette name gives its shade, #hex stays as is. */
export function themeColor(color: string | undefined, theme: Pick<ThemeTokens, 'palette'>, fallback: string): string {
  if (!isWidgetColor(color)) return fallback;
  return isPaletteName(color) ? theme.palette[color] : color;
}

export type AlertLevel = WidgetStatus;

/** How the server names a widget in a value's "w": "dashboardId/widgetId". */
export function widgetRef(dashboardId: string, widgetId: string): string {
  return `${dashboardId}/${widgetId}`;
}

/** The widget's status as the server sent it with the value; undefined: normal. */
export function serverStatus(value: DataValue | undefined, dashboardId: string | undefined, widgetId: string): AlertLevel | undefined {
  return dashboardId ? value?.w?.[widgetRef(dashboardId, widgetId)] : undefined;
}

/** The widget's own levels (options "warning" and "critical"); undefined when it has neither. */
export interface Levels {
  warning?: number;
  critical?: number;
}

export function widgetLevels(widget: DashboardWidget): Levels | undefined {
  const warning = optionNumber(widget, 'warning');
  const critical = optionNumber(widget, 'critical');
  return warning === undefined && critical === undefined ? undefined : { warning, critical };
}

/** Whether the widget blinks at critical (option "blink", on unless turned off). */
export function widgetBlinks(widget: DashboardWidget): boolean {
  return optionBoolean(widget, 'blink') ?? true;
}

/**
 * How many seconds the widget has to stay critical before the phone plays a sound (options "sound" and
 * "soundAfter"); undefined when it plays none: sound off, no critical level, or no data to watch.
 */
export function widgetSoundDelay(widget: DashboardWidget): number | undefined {
  if (!widget.bind.value || optionBoolean(widget, 'sound') !== true) return undefined;
  if (optionNumber(widget, 'critical') === undefined) return undefined;
  return optionNumber(widget, 'soundAfter') ?? 15;
}

/**
 * The server's rule (higher is worse), for the editor's preview of levels not saved yet; the phone takes the
 * status the server sends.
 */
export function levelOf(value: DataValue | undefined, levels: Levels | undefined): AlertLevel | undefined {
  const v = value?.v;
  if (typeof v !== 'number' || !levels) return undefined;
  if (levels.critical !== undefined && v >= levels.critical) return 'critical';
  if (levels.warning !== undefined && v >= levels.warning) return 'warning';
  return undefined;
}

/** How a widget shows the status the server computed for it. */
export interface StatusLook {
  /** For the value itself (ring, chart, number): the accent, or the status color. */
  color: string;
  /** Short text for the card: "stale" first, then the status (never shown by color alone). */
  badge?: string;
  badgeColor?: string;
  /** A frame around the card in the status color, blinking at critical when the widget says so; not for a stale value. */
  alert?: { level: AlertLevel; color: string; blink: boolean };
}

export function statusLook(
  value: DataValue | undefined,
  accent: string,
  theme: Pick<ThemeTokens, 'warning' | 'critical'>,
  level?: AlertLevel,
  blink = true,
): StatusLook {
  // Always the theme's warning and critical colors (user's decision 2026-12-05).
  const color = !level ? accent : level === 'critical' ? theme.critical : theme.warning;

  if (value?.stale) return { color, badge: 'stale' };
  if (!level) return { color };
  // Only critical blinks (user's decision 2026-12-05); warning keeps a still frame.
  return { color, badge: level, badgeColor: color, alert: { level, color, blink: blink && level === 'critical' } };
}

/** Half a blink of a critical card in ms: twice a second, under 3 flashes a second (photosensitive epilepsy). */
export const BLINK_HALF_PERIOD_MS = 250;

/** Why there is no value, when the catalog says the PC cannot give it yet (e.g. "Start LibreHardwareMonitor..."). */
export function setupNote(value: DataValue | undefined, info: CatalogKey | undefined): string | undefined {
  if (value?.v !== undefined && value.v !== null) return undefined;
  if (!info || info.state === 'available') return undefined;
  return info.reason ?? (info.state === 'needsSetup' ? 'Needs setup on the PC' : 'Not available on this PC');
}

/** Lines at the widget's warning and critical levels in the theme's colors; only those inside the chart's range. */
export function thresholdGuides(
  levels: Levels | undefined,
  range: { min: number; max: number },
  theme: Pick<ThemeTokens, 'warning' | 'critical'>,
): { value: number; color: string }[] {
  if (!levels) return [];
  const guides: { value: number; color: string }[] = [];
  if (levels.warning !== undefined) guides.push({ value: levels.warning, color: theme.warning });
  if (levels.critical !== undefined) guides.push({ value: levels.critical, color: theme.critical });
  return guides.filter(guide => Number.isFinite(guide.value) && guide.value > range.min && guide.value < range.max);
}
