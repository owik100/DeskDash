/**
 * The texts of the clocks: the mini widget in the dashboard's top bar and the clock widget (its sizes too), from the
 * device's time. No React here: tested under Node (clock-text.test.ts), and the admin panel uses it too.
 */

import type { HeadWidget } from './protocol/types.ts';

export type ClockFormat = '24h' | '12h';

/** `config.format` of a clock: "12h", or 24h for a missing or any other value. */
export function clockFormatOf(config: HeadWidget['config']): ClockFormat {
  return config?.format === '12h' ? '12h' : '24h';
}

const two = (n: number) => String(n).padStart(2, '0');

/** 24h: "HH:mm" zero-padded. 12h: "h:mm" (1-12, no pad) and the suffix AM or PM. With seconds: ":ss" after it. */
export function clockText(
  at: Date | WallTime,
  format: ClockFormat,
  seconds = false,
): { time: string; suffix: 'AM' | 'PM' | null } {
  const { hours, minutes, seconds: s } = at instanceof Date ? localTime(at) : at;
  const rest = `:${two(minutes)}${seconds ? `:${two(s)}` : ''}`;
  if (format === '24h') return { time: `${two(hours)}${rest}`, suffix: null };
  return { time: `${hours % 12 || 12}${rest}`, suffix: hours < 12 ? 'AM' : 'PM' };
}

/** What a clock on the wall and a calendar show at some place. */
export interface WallTime {
  hours: number;
  minutes: number;
  seconds: number;
  year: number;
  /** 1 to 31. */
  day: number;
  /** 0 (January) to 11. */
  month: number;
  /** 0 (Sunday) to 6. */
  weekday: number;
}

function localTime(date: Date): WallTime {
  return {
    hours: date.getHours(),
    minutes: date.getMinutes(),
    seconds: date.getSeconds(),
    year: date.getFullYear(),
    day: date.getDate(),
    month: date.getMonth(),
    weekday: date.getDay(),
  };
}

/** The value of a clock's zone that means the device's own. */
export const DEVICE_ZONE = 'device';

/**
 * The places a clock can show: a well-known city for every full hour from UTC, from west to east. The offset is the
 * standard (winter) one, as Windows lists them; the clock itself follows the summer time of the zone.
 */
export const ClockZones: readonly { value: string; offset: string; city: string }[] = [
  { value: 'Pacific/Pago_Pago', offset: 'UTC-11:00', city: 'Pago Pago' },
  { value: 'Pacific/Honolulu', offset: 'UTC-10:00', city: 'Honolulu' },
  { value: 'America/Anchorage', offset: 'UTC-09:00', city: 'Anchorage' },
  { value: 'America/Los_Angeles', offset: 'UTC-08:00', city: 'Los Angeles' },
  { value: 'America/Denver', offset: 'UTC-07:00', city: 'Denver' },
  { value: 'America/Chicago', offset: 'UTC-06:00', city: 'Chicago' },
  { value: 'America/New_York', offset: 'UTC-05:00', city: 'New York' },
  { value: 'America/Caracas', offset: 'UTC-04:00', city: 'Caracas' },
  { value: 'America/Argentina/Buenos_Aires', offset: 'UTC-03:00', city: 'Buenos Aires' },
  { value: 'America/Godthab', offset: 'UTC-02:00', city: 'Nuuk' },
  { value: 'Atlantic/Cape_Verde', offset: 'UTC-01:00', city: 'Praia' },
  { value: 'Europe/London', offset: 'UTC+00:00', city: 'London' },
  { value: 'Europe/Warsaw', offset: 'UTC+01:00', city: 'Warsaw' },
  { value: 'Europe/Athens', offset: 'UTC+02:00', city: 'Athens' },
  { value: 'Europe/Istanbul', offset: 'UTC+03:00', city: 'Istanbul' },
  { value: 'Asia/Dubai', offset: 'UTC+04:00', city: 'Dubai' },
  { value: 'Asia/Karachi', offset: 'UTC+05:00', city: 'Karachi' },
  { value: 'Asia/Dhaka', offset: 'UTC+06:00', city: 'Dhaka' },
  { value: 'Asia/Bangkok', offset: 'UTC+07:00', city: 'Bangkok' },
  { value: 'Asia/Singapore', offset: 'UTC+08:00', city: 'Singapore' },
  { value: 'Asia/Tokyo', offset: 'UTC+09:00', city: 'Tokyo' },
  { value: 'Australia/Sydney', offset: 'UTC+10:00', city: 'Sydney' },
  { value: 'Pacific/Noumea', offset: 'UTC+11:00', city: 'Nouméa' },
  { value: 'Pacific/Auckland', offset: 'UTC+12:00', city: 'Auckland' },
  { value: 'Pacific/Tongatapu', offset: 'UTC+13:00', city: "Nuku'alofa" },
  { value: 'Pacific/Kiritimati', offset: 'UTC+14:00', city: 'Kiritimati' },
];

/** The city of a clock's zone; undefined for the device's own time. */
export function zoneCity(zone: string | undefined): string | undefined {
  return ClockZones.find(z => z.value === zone)?.city;
}

/** Making a formatter is slow; a clock with seconds needs one every second. */
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The time in the zone (none or "device": the device's own). Undefined when the device does not know the zone: a
 * clock then shows no time rather than a wrong one.
 */
export function zonedTime(date: Date, zone: string | undefined): WallTime | undefined {
  if (zone === undefined || zone === DEVICE_ZONE) return localTime(date);
  try {
    let format = formatters.get(zone);
    if (!format) {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
      formatters.set(zone, format);
    }
    const parts = format.formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === type)?.value);
    const [year, month, day] = [part('year'), part('month') - 1, part('day')];
    const time: WallTime = {
      // Some engines write midnight as 24.
      hours: part('hour') % 24,
      minutes: part('minute'),
      seconds: part('second'),
      year,
      day,
      month,
      weekday: new Date(Date.UTC(year, month, day)).getUTCDay(),
    };
    return Object.values(time).every(Number.isFinite) ? time : undefined;
  } catch {
    return undefined;
  }
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** How a clock writes the date, for the editor; the value is kept in the dashboard. */
export const DateFormats = [
  { value: 'day-month', label: 'Tuesday, 22 December' },
  { value: 'month-day', label: 'Tuesday, December 22' },
  { value: 'dd.mm.yyyy', label: '22.12.2026 (dd.mm.yyyy)' },
  { value: 'ddd dd.mm.yyyy', label: 'Tue, 22.12.2026' },
  { value: 'dd/mm/yyyy', label: '22/12/2026 (dd/mm/yyyy)' },
  { value: 'mm/dd/yyyy', label: '12/22/2026 (mm/dd/yyyy)' },
  { value: 'yyyy-mm-dd', label: '2026-12-22 (yyyy-mm-dd)' },
] as const;

export type DateFormat = (typeof DateFormats)[number]['value'];

/** The date in the format, then shorter forms of it for a narrow card. */
export function dateTexts(time: WallTime, format: DateFormat): string[] {
  const weekday = DAYS[time.weekday];
  const month = MONTHS[time.month];
  const [ddd, mmm] = [weekday.slice(0, 3), month.slice(0, 3)];
  const [d, m, y] = [two(time.day), two(time.month + 1), time.year];
  switch (format) {
    case 'day-month':
      return [`${weekday}, ${time.day} ${month}`, `${ddd}, ${time.day} ${mmm}`, `${time.day} ${mmm}`];
    case 'month-day':
      return [`${weekday}, ${month} ${time.day}`, `${ddd}, ${mmm} ${time.day}`, `${mmm} ${time.day}`];
    case 'dd.mm.yyyy':
      return [`${d}.${m}.${y}`, `${d}.${m}`];
    case 'ddd dd.mm.yyyy':
      return [`${ddd}, ${d}.${m}.${y}`, `${ddd}, ${d}.${m}`, `${d}.${m}`];
    case 'dd/mm/yyyy':
      return [`${d}/${m}/${y}`, `${d}/${m}`];
    case 'mm/dd/yyyy':
      return [`${m}/${d}/${y}`, `${m}/${d}`];
    case 'yyyy-mm-dd':
      return [`${y}-${m}-${d}`, `${m}-${d}`];
  }
}

/**
 * What can stand under a clock's time, the longest first (clockLayout takes the first that fits): the date, after the
 * city when the clock shows another place, whose name matters most. Without a date format: only the city, if any.
 */
export function clockLines(time: WallTime | undefined, city: string | undefined, date: DateFormat | undefined): string[] {
  const dates = time && date ? dateTexts(time, date) : [];
  return city ? [...dates.map(text => `${city} · ${text}`), city] : dates;
}

/** Widths in parts of the font size, a little generous, so the texts fit in every system font. */
const DIGIT = 0.62;
const COLON = 0.32;
const LETTER = 0.56;
const SUFFIX_SIZE = 0.4;
/** AM or PM at its size, with the gap before it. */
const SUFFIX = 0.75;
const TIME_LINE = 1.15;
const MAX_TIME = 120;
/** The line under the time shows only when the time stays at least this big. */
const MIN_TIME_WITH_LINE = 22;

/** Font size of the line with the date: small on a low or a narrow card. */
export function lineSizeIn(room: { width: number; height: number }): number {
  return Math.round(Math.max(11, Math.min(20, room.height * 0.16, room.width * 0.13)));
}

/** The first (longest) of the texts that fits the width at this font size. */
export function fitLine(lines: readonly string[], width: number, size: number): string | undefined {
  return lines.find(text => text.length * LETTER * size <= width);
}

export interface ClockLayout {
  /** Font size and line height of the time. */
  size: number;
  height: number;
  suffixSize: number;
  /** Under the time; undefined: nothing, or no room. */
  line: string | undefined;
  lineSize: number;
}

/** The time as big as the room allows, always sized for two-digit hours, so it does not jump at 10 o'clock. */
export function clockLayout(
  room: { width: number; height: number },
  { format, seconds, lines }: { format: ClockFormat; seconds: boolean; lines: readonly string[] },
): ClockLayout {
  const wide = (seconds ? 6 * DIGIT + 2 * COLON : 4 * DIGIT + COLON) + (format === '12h' ? SUFFIX : 0);
  const sizeIn = (height: number) => Math.floor(Math.min(room.width / wide, height / TIME_LINE, MAX_TIME));
  const lineSize = lineSizeIn(room);
  const under = sizeIn(room.height - Math.ceil(lineSize * 1.4));
  const withLine = lines.length > 0 && under >= Math.min(MIN_TIME_WITH_LINE, sizeIn(room.height));
  const size = Math.max(10, withLine ? under : sizeIn(room.height));
  return {
    size,
    height: Math.round(size * TIME_LINE),
    suffixSize: Math.max(9, Math.round(size * SUFFIX_SIZE)),
    line: withLine ? (fitLine(lines, room.width, lineSize) ?? lines[lines.length - 1]) : undefined,
    lineSize,
  };
}

/** Milliseconds from this moment to the next full minute, 1 to 60000 (a full minute exactly on the boundary). */
export function msToNextMinute(date: Date): number {
  return 60000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}

/** Milliseconds from this moment to the next full second, 1 to 1000. */
export function msToNextSecond(date: Date): number {
  return 1000 - date.getMilliseconds();
}
