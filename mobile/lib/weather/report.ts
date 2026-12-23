/**
 * The weather of a place as the server sends it (DeskDash.Core WeatherReport), checked, and its texts. No React here:
 * tested under Node (report.test.ts).
 */
import { zonedTime } from '../clock-text.ts';
import type { JsonValue } from '../protocol/types';
import type { Sky } from './pictures.ts';

/** Temperatures in °C, times in ms; null: the service gave none. */
export interface WeatherReport {
  /** When the weather was measured. */
  at: number;
  /** The place's own time zone, for its hours and days. */
  zone: string;
  temp: number | null;
  /** What it feels like with the wind and the humidity. */
  feels: number | null;
  /** 0 to 100. */
  humidity: number | null;
  /** km/h. */
  wind: number | null;
  code: number | null;
  day: boolean;
  hours: WeatherHour[];
  days: WeatherDay[];
}

export interface WeatherHour {
  at: number;
  temp: number | null;
  code: number | null;
  day: boolean;
  /** Chance of rain or snow, 0 to 100. */
  chance: number | null;
}

export interface WeatherDay {
  /** "2026-12-23", in the place's zone. */
  date: string;
  code: number | null;
  max: number | null;
  min: number | null;
  chance: number | null;
}

type JsonObject = Record<string, JsonValue>;

const objectOf = (value: JsonValue | undefined): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : null;
const objects = (value: JsonValue | undefined): JsonObject[] =>
  Array.isArray(value) ? value.map(objectOf).filter((v): v is JsonObject => v !== null) : [];
const number = (value: JsonValue | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The report from a data value; null when there is none or the value is not one. */
export function readWeather(value: JsonValue | undefined): WeatherReport | null {
  const report = objectOf(value);
  const at = number(report?.at);
  if (!report || at === null) return null;
  return {
    at: at * 1000,
    zone: typeof report.zone === 'string' ? report.zone : 'UTC',
    temp: number(report.temp),
    feels: number(report.feels),
    humidity: number(report.humidity),
    wind: number(report.wind),
    code: number(report.code),
    day: report.day !== false,
    hours: objects(report.hours).flatMap(h => {
      const time = number(h.at);
      return time === null
        ? []
        : [{ at: time * 1000, temp: number(h.temp), code: number(h.code), day: h.day !== false, chance: number(h.chance) }];
    }),
    days: objects(report.days).flatMap(d =>
      typeof d.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.date)
        ? [{ date: d.date, code: number(d.code), max: number(d.max), min: number(d.min), chance: number(d.chance) }]
        : [],
    ),
  };
}

/** The weather codes of the WMO the service uses, in words short enough for a card. */
const CODES: Record<number, { sky: Sky; text: string }> = {
  0: { sky: 'clear', text: 'Clear' },
  1: { sky: 'mostly', text: 'Mostly clear' },
  2: { sky: 'partly', text: 'Partly cloudy' },
  3: { sky: 'overcast', text: 'Overcast' },
  45: { sky: 'fog', text: 'Fog' },
  48: { sky: 'fog', text: 'Freezing fog' },
  51: { sky: 'drizzle', text: 'Light drizzle' },
  53: { sky: 'drizzle', text: 'Drizzle' },
  55: { sky: 'drizzle', text: 'Heavy drizzle' },
  56: { sky: 'sleet', text: 'Icy drizzle' },
  57: { sky: 'sleet', text: 'Icy drizzle' },
  61: { sky: 'rain', text: 'Light rain' },
  63: { sky: 'rain', text: 'Rain' },
  65: { sky: 'rain', text: 'Heavy rain' },
  66: { sky: 'sleet', text: 'Freezing rain' },
  67: { sky: 'sleet', text: 'Freezing rain' },
  71: { sky: 'snow', text: 'Light snow' },
  73: { sky: 'snow', text: 'Snow' },
  75: { sky: 'snow', text: 'Heavy snow' },
  77: { sky: 'snow', text: 'Snow grains' },
  80: { sky: 'showers', text: 'Light showers' },
  81: { sky: 'showers', text: 'Showers' },
  82: { sky: 'showers', text: 'Heavy showers' },
  85: { sky: 'snow', text: 'Snow showers' },
  86: { sky: 'snow', text: 'Snow showers' },
  95: { sky: 'storm', text: 'Thunderstorm' },
  96: { sky: 'storm', text: 'Storm and hail' },
  99: { sky: 'storm', text: 'Storm and hail' },
};

/** What a code means; undefined for none or one not known: then no picture is shown rather than a wrong one. */
export function weatherOf(code: number | null): { sky: Sky; text: string } | undefined {
  return code === null ? undefined : CODES[code];
}

/** The units of the weather: °C with km/h, or °F with mph. */
export type Units = 'c' | 'f';

/** "5°", "−3°"; never "−0°". */
export function degrees(celsius: number | null, units: Units = 'c'): string {
  if (celsius === null) return '—';
  const rounded = Math.round(units === 'f' ? celsius * 1.8 + 32 : celsius);
  return `${rounded < 0 ? '−' : ''}${Math.abs(rounded)}°`;
}

export type Reading = 'feels' | 'chance' | 'wind' | 'humidity';

/** The small readings a widget can show, the most useful first: a card with little room has only those. */
export const Readings: readonly Reading[] = ['feels', 'chance', 'wind', 'humidity'];

/** A small reading as a label and a value. */
export function readingText(report: WeatherReport, reading: Reading, now: number, units: Units): { label: string; value: string } {
  const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value)}%`);
  switch (reading) {
    case 'feels':
      return { label: 'Feels like', value: degrees(report.feels, units) };
    case 'chance': {
      // Of the hour going on; what would fall is said as what the hour is like, or the temperature, makes it.
      const hour = report.hours.filter(h => h.at <= now).at(-1) ?? report.hours.at(0);
      const sky = weatherOf(hour?.code ?? null)?.sky;
      const snow = sky === 'snow' || (sky !== 'rain' && sky !== 'drizzle' && sky !== 'showers' && (hour?.temp ?? 1) < 0);
      return { label: snow ? 'Snow' : 'Rain', value: percent(hour?.chance ?? null) };
    }
    case 'wind':
      return { label: 'Wind', value: report.wind === null ? '—' : units === 'f' ? `${Math.round(report.wind / 1.609344)} mph` : `${Math.round(report.wind)} km/h` };
    case 'humidity':
      return { label: 'Humidity', value: percent(report.humidity) };
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** The hours still to come: the report may be up to three hours old, and the hour going on is what the card shows big. */
export function comingHours(report: WeatherReport, now: number): WeatherHour[] {
  return report.hours.filter(hour => hour.at > now);
}

/** The hour in the place's zone, "15"; without the zone on the device "—", not a wrong hour. */
export function hourText(hour: WeatherHour, zone: string): string {
  const time = zonedTime(new Date(hour.at), zone);
  return time ? two(time.hours) : '—';
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The date in the place's zone; without the zone on the device, the UTC one. */
function dateIn(zone: string, now: number): string {
  const time = zonedTime(new Date(now), zone);
  return time ? `${time.year}-${two(time.month + 1)}-${two(time.day)}` : new Date(now).toISOString().slice(0, 10);
}

/** Today at the place and the days after it: after midnight an old report still begins with yesterday. */
export function comingDays(report: WeatherReport, now: number): WeatherDay[] {
  const today = dateIn(report.zone, now);
  return report.days.filter(day => day.date >= today);
}

/** "Today", then "Thu"... */
export function dayText(day: WeatherDay, zone: string, now: number): string {
  return day.date === dateIn(zone, now) ? 'Today' : DAYS[new Date(`${day.date}T00:00:00Z`).getUTCDay()];
}

/** Where a day's temperatures lie in those of all the days shown, as parts of the bar, 0 to 1. */
export function dayRange(day: WeatherDay, days: readonly WeatherDay[]): { from: number; to: number } | undefined {
  const lows = days.flatMap(d => (d.min === null ? [] : [d.min]));
  const highs = days.flatMap(d => (d.max === null ? [] : [d.max]));
  if (day.min === null || day.max === null) return undefined;
  const [low, high] = [Math.min(...lows), Math.max(...highs)];
  return high > low ? { from: (day.min - low) / (high - low), to: (day.max - low) / (high - low) } : { from: 0, to: 1 };
}

/** When the weather was measured, on the device's clock: "as of 14:15". For a report the service did not renew. */
export function asOf(report: WeatherReport): string {
  const at = new Date(report.at);
  return `as of ${two(at.getHours())}:${two(at.getMinutes())}`;
}
