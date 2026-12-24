/**
 * The air of a place as the server sends it (DeskDash.Core AirReport), checked, and its texts. No React here: tested
 * under Node (air.test.ts).
 */
import type { PaletteName } from '../../constants/theme.ts';
import type { JsonValue } from '../protocol/types';
import { widthOf } from '../rates/rate-card.ts';

export interface AirHour {
  at: number;
  index: number;
}

/** Times in ms; dust in µg/m³, null: the service gave none. */
export interface AirReport {
  /** When it was fetched. */
  at: number;
  /** The European air quality index now: 0 is clean, above 100 the worst level. */
  index: number;
  pm25: number | null;
  pm10: number | null;
  /** The forecast; hours without an index are left out. */
  hours: AirHour[];
}

const finite = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** The report from a data value; null when there is none, the value is not one, or it has no index. */
export function readAir(value: JsonValue | undefined): AirReport | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const { at, index, pm25, pm10, hours } = value as Record<string, JsonValue>;
  if (!finite(at) || !finite(index)) return null;
  return {
    at: at * 1000,
    index,
    pm25: finite(pm25) ? pm25 : null,
    pm10: finite(pm10) ? pm10 : null,
    hours: (Array.isArray(hours) ? hours : []).flatMap(hour => {
      if (hour === null || typeof hour !== 'object' || Array.isArray(hour)) return [];
      return finite(hour.at) && finite(hour.index) ? [{ at: hour.at * 1000, index: hour.index }] : [];
    }),
  };
}

export interface AirLevel {
  text: string;
  /** For the narrowest cards. */
  short: string;
  /** A color of the palette, or one of the two of the theme that are kept for warnings, as this is one. */
  color: PaletteName | 'warning' | 'critical';
}

/** The levels of the European index, each with the highest index it has. */
const LEVELS: readonly (AirLevel & { upTo: number })[] = [
  { upTo: 20, text: 'Good', short: 'Good', color: 'jade' },
  { upTo: 40, text: 'Fair', short: 'Fair', color: 'lime' },
  { upTo: 60, text: 'Moderate', short: 'Moderate', color: 'warning' },
  { upTo: 80, text: 'Poor', short: 'Poor', color: 'clay' },
  { upTo: 100, text: 'Very poor', short: 'Very poor', color: 'critical' },
  { upTo: Infinity, text: 'Extremely poor', short: 'Extreme', color: 'orchid' },
];

/** Of the index as it is shown, so 20.4 reads as 20 and is good. */
export function airLevel(index: number): AirLevel {
  return LEVELS.find(level => Math.round(index) <= level.upTo)!;
}

/** The hour going on and those to come: the report may be up to three hours old. */
export function airHours(report: AirReport, now: number): AirHour[] {
  return report.hours.filter(hour => hour.at > now - 3_600_000);
}

/** "● Fair" in the words that fit a card this wide, and its font: a little smaller than the other texts (`font`) where a word needs it. */
export const levelSaid = (level: AirLevel, width: number) => (widthOf(`● ${level.text}`, 11) <= width ? level.text : level.short);
export const levelFont = (said: string, width: number, font: number) => Math.max(10, Math.min(font, Math.floor(width / widthOf(`● ${said}`, 1))));

const dust = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
const two = (n: number) => String(n).padStart(2, '0');

/**
 * The line under the index, the longest first, for the width there is: "PM2.5 9.5 · PM10 12 µg/m³", without the unit, the
 * fine dust alone. A report the service did not renew says when it is from, on the device's clock.
 */
export function airNotes(report: AirReport, options: { dust: boolean; old: boolean }): string[] {
  const at = new Date(report.at);
  if (options.old) return [`as of ${two(at.getHours())}:${two(at.getMinutes())}`];
  if (!options.dust) return [];
  const parts = [...(report.pm25 === null ? [] : [`PM2.5 ${dust(report.pm25)}`]), ...(report.pm10 === null ? [] : [`PM10 ${dust(report.pm10)}`])];
  return parts.length === 0 ? [] : [`${parts.join(' · ')} µg/m³`, parts.join(' · '), parts[0]];
}

/** "AQI 24 – 45": the lowest and the highest index of the hours; it also says what the big number is. */
export function airSpread(hours: readonly AirHour[]): string {
  const all = hours.map(hour => Math.round(hour.index));
  return `AQI ${Math.min(...all)} – ${Math.max(...all)}`;
}

export interface AirBar {
  x: number;
  y: number;
  width: number;
  height: number;
  color: AirLevel['color'];
}

/** Clean air fills at most this much of the chart: the bars of a good day must not look like those of a bad one. */
const LEAST_TOP = 60;

/** A bar an hour, as high as its index and in the color of its level. */
export function airBars(hours: readonly AirHour[], width: number, height: number): AirBar[] {
  const top = Math.max(LEAST_TOP, ...hours.map(hour => hour.index));
  const step = width / hours.length;
  const gap = Math.min(3, step * 0.3);
  return hours.map((hour, i) => {
    const tall = Math.max(2, (Math.max(0, hour.index) / top) * height);
    return { x: i * step, y: height - tall, width: step - gap, height: tall, color: airLevel(hour.index).color };
  });
}

/** The key of the air of a place, from the one of its weather: the editor's search of cities gives that. */
export const airKeyOf = (weatherKey: string) => weatherKey.replace(/^weather\./, 'air.');

/** And back: the key of the weather there. */
export const weatherKeyOf = (airKey: string) => airKey.replace(/^air\./, 'weather.');
