/**
 * Calendars as the server sends them (DeskDash.Core CalendarReport), checked, put together into one list, its texts, and
 * where a card of any size puts them. Days are those of the device. No React here: tested under Node (agenda.test.ts).
 */
import { PaletteOrder, type PaletteName } from '../../constants/theme.ts';
import { clockText, type ClockFormat } from '../clock-text.ts';
import { ROW_GAP, fontOf, linesOf, smallOf } from '../feeds/feed.ts';
import type { JsonValue } from '../protocol/types';
import { lineOf, widthOf, type Room } from '../rates/rate-card.ts';

/** Times in ms. */
export interface CalendarEvent {
  title: string;
  place: string | null;
  start: number;
  /** When it is over; of whole days: the midnight after the last. */
  end: number;
  wholeDay: boolean;
}

export interface Calendar {
  /** What the calendar calls itself. */
  title: string;
  events: CalendarEvent[];
}

/** An event with the number of its calendar in the widget, from 0. */
export interface PlannedEvent extends CalendarEvent {
  calendar: number;
}

/** The slots of a widget's calendars, in the order of their colors. */
export const CALENDAR_SLOTS = ['value', 'calendar2', 'calendar3', 'calendar4', 'calendar5'] as const;

/** The data keys of a widget's calendars, each once. */
export function calendarKeysOf(bind: Readonly<Record<string, string>>): string[] {
  return [...new Set(CALENDAR_SLOTS.flatMap(slot => bind[slot] || []))];
}

/** The color of each of the widget's calendars: the first has the widget's, the others the next of the palette that is not it. */
export function calendarColors(accent: string | undefined, count: number): string[] {
  const first: string = accent ?? CALENDAR_COLOR;
  return [first, ...PaletteOrder.filter(name => name !== first)].slice(0, count);
}

/** The first calendar's color when the widget sets none (AreaAccents has the same). */
const CALENDAR_COLOR: PaletteName = 'iris';

const isObject = (value: JsonValue | undefined): value is Record<string, JsonValue> => value !== null && typeof value === 'object' && !Array.isArray(value);
const isTime = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** The midnight a day ("2026-12-24") starts with on this device; undefined when it is not one. */
function midnightOf(day: JsonValue | undefined): number | undefined {
  const parts = typeof day === 'string' ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(day) : null;
  return parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])).getTime() : undefined;
}

/** The calendar from a data value; null when there is none or the value is not one. */
export function readCalendar(value: JsonValue | undefined): Calendar | null {
  if (!isObject(value) || !Array.isArray(value.events)) return null;
  return {
    title: typeof value.title === 'string' ? value.title : '',
    events: value.events.flatMap((event): CalendarEvent[] => {
      if (!isObject(event) || typeof event.title !== 'string' || event.title === '') return [];
      const { title } = event;
      const place = typeof event.place === 'string' && event.place !== '' ? event.place : null;
      const [day, until] = [midnightOf(event.day), midnightOf(event.until)];
      if (day !== undefined && until !== undefined) return until > day ? [{ title, place, start: day, end: until, wholeDay: true }] : [];
      if (!isTime(event.start) || !isTime(event.end)) return [];
      return [{ title, place, start: event.start * 1000, end: Math.max(event.start, event.end) * 1000, wholeDay: false }];
    }),
  };
}

/** The midnight before this time, or as many days later; days are not all 24 hours long. */
export function dayOf(at: number, later = 0): number {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + later).getTime();
}

/** The last day of an event. One that ends at midnight does not go on into the next. */
const lastDayOf = (event: CalendarEvent) => dayOf(Math.max(event.start, event.end - 1));

/** The day an event is listed under: its first, or today when it began before. */
export const listedOn = (event: CalendarEvent, now: number) => Math.max(dayOf(event.start), dayOf(now));

const isOn = (event: CalendarEvent, now: number) => event.start <= now;

/** The events of all the calendars that are not over, by day, those of whole days first. */
export function planned(calendars: readonly (Calendar | null)[], now: number): PlannedEvent[] {
  return calendars
    .flatMap((calendar, i) => (calendar?.events ?? []).map(event => ({ ...event, calendar: i })))
    .filter(event => event.end > now || event.start >= now)
    .sort((a, b) => listedOn(a, now) - listedOn(b, now) || Number(b.wholeDay) - Number(a.wholeDay) || a.start - b.start || a.calendar - b.calendar || (a.title < b.title ? -1 : 1));
}

/**
 * The one event a small card shows: at a time today, else one of the whole day that starts today, else the next to come.
 * A trip that goes on for weeks would hide everything else, so it is the last choice.
 */
export function nextOf(events: readonly PlannedEvent[], now: number): PlannedEvent | undefined {
  const today = dayOf(now);
  return (
    events.find(e => !e.wholeDay && (dayOf(e.start) === today || (isOn(e, now) && lastDayOf(e) === today))) ??
    events.find(e => dayOf(e.start) === today) ??
    events.find(e => !isOn(e, now)) ??
    events[0]
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MINUTE = 60_000;

/** "28 Dec". */
function dateText(at: number): string {
  const date = new Date(at);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

const weekday = (at: number) => WEEKDAYS[new Date(at).getDay()];

/** "09:00", or "9:00 AM". */
export function timeText(at: number, format: ClockFormat): string {
  const { time, suffix } = clockText(new Date(at), format);
  return suffix ? `${time} ${suffix}` : time;
}

/** "Today", "Tomorrow" or "Mon 28 Dec". */
export function dayText(day: number, now: number): string {
  if (day === dayOf(now)) return 'Today';
  if (day === dayOf(now, 1)) return 'Tomorrow';
  return `${weekday(day)} ${dateText(day)}`;
}

/** When an event that goes on, or takes several days, is over: "until 10:00", "until Wed 30 Dec"; empty for the others. */
function untilText(event: CalendarEvent, now: number, format: ClockFormat): string {
  const last = lastDayOf(event);
  if (event.wholeDay) return last > listedOn(event, now) ? `until ${weekday(last)} ${dateText(last)}` : '';
  if (last > listedOn(event, now)) return `until ${weekday(last)} ${dateText(last)}`;
  return isOn(event, now) ? `until ${timeText(event.end, format)}` : '';
}

/** When an event is, in full and then shorter, for a card that shows only it. */
export function whenTexts(event: CalendarEvent, now: number, format: ClockFormat): string[] {
  const day = listedOn(event, now);
  const name = dayText(day, now);
  const until = untilText(event, now, format);
  const near = day <= dayOf(now, 1);
  if (event.wholeDay) return [...(until ? [`${name}, ${until}`] : []), name, ...(near ? [] : [dateText(day)])];
  if (isOn(event, now)) return [`Now, ${until}`, until, 'Now'];

  const minutes = Math.ceil((event.start - now) / MINUTE);
  const at = timeText(event.start, format);
  if (minutes <= 60) return [`In ${minutes} min, ${at}`, `In ${minutes} min`];
  const end = until ? `, ${until}` : event.end > event.start ? `–${timeText(event.end, format)}` : '';
  const short = day === dayOf(now) ? [at] : near ? [`${weekday(day)} ${at}`, at] : [`${dateText(day)} ${at}`, dateText(day)];
  return [...(end ? [`${name} ${at}${end}`] : []), `${name} ${at}`, ...short];
}

export interface AgendaRow {
  event: PlannedEvent;
  /** In a column of its own on a wide card: "09:00", "Now" or "All day"; empty on a narrow one. */
  time: string;
  /** Lines its title gets; a longer one ends with "…". */
  lines: number;
  /** Under the title: the time on a narrow card, how long it goes on, the place. Empty: none. */
  under: string;
}

export interface AgendaDay {
  /** Its midnight. */
  day: number;
  name: string;
  rows: AgendaRow[];
}

export type AgendaCard = {
  /** Font sizes of the titles and of the rest. */
  font: number;
  small: number;
} & (
  | {
      look: 'list';
      /** The width of the column with the times; 0: a narrow card, without one. */
      timeWidth: number;
      /** The days that fit, with their events. */
      days: AgendaDay[];
      /** Whether the line about calendars that can't be read fits at the bottom. */
      note: boolean;
    }
  | {
      look: 'one';
      event: PlannedEvent;
      /** Undefined: no room. */
      when: string | undefined;
      lines: number;
      place: string | undefined;
    }
);

/** Between two days, under the name of a day, between the color of a calendar and the rest, and after the times. */
export const DAY_GAP = 12;
export const NAME_GAP = 5;
export const MARK = 3;
export const MARK_GAP = 8;
export const TIME_GAP = 10;
/** Before the time on a card with one event, in the calendar's color. */
export const DOT = '● ';

const MIN_FONT = 11;
const MAX_ONE = 22;
/** The place of the one event is left out before its title gets smaller than this. */
const GOOD_ONE = 14;
/** From this width on the times have a column of their own. */
const WIDE = 200;

export interface AgendaOptions {
  place: boolean;
  format: ClockFormat;
  /** Some calendars can't be read: the list says so in a line at the bottom. */
  note?: boolean;
}

/** What a card of this size shows: a list by days when at least two events fit, else the next one. Undefined: there are none. */
export function agendaCard(room: Room, events: readonly PlannedEvent[], options: AgendaOptions, now: number): AgendaCard | undefined {
  const next = nextOf(events, now);
  if (!next) return undefined;
  // Without the places when only so there is room for a list.
  for (const place of options.place ? [true, false] : [false]) {
    const list = listCard(room, events, { ...options, place }, now);
    if (list.days.reduce((sum, day) => sum + day.rows.length, 0) > 1) return list;
  }
  return oneCard(room, next, options, now);
}

function listCard({ width, height }: Room, events: readonly PlannedEvent[], { place, format, note }: AgendaOptions, now: number) {
  const font = fontOf(width);
  const small = smallOf(width);
  const wide = width >= WIDE;
  const timeOf = (event: PlannedEvent) => (event.wholeDay ? 'All day' : isOn(event, now) ? 'Now' : timeText(event.start, format));
  const timeWidth = wide ? Math.ceil(Math.max(...events.map(event => widthOf(timeOf(event), small)))) : 0;
  const textWidth = width - MARK - MARK_GAP - (wide ? timeWidth + TIME_GAP : 0);

  let left = height - (note ? lineOf(small) + ROW_GAP : 0);
  const days: AgendaDay[] = [];
  for (const event of events) {
    const day = listedOn(event, now);
    const isNew = days.at(-1)?.day !== day;
    const time = timeOf(event);
    const under = [wide || event.wholeDay ? '' : time, untilText(event, now, format), place ? (event.place ?? '') : ''].filter(Boolean).join(' · ');
    const lines = Math.min(2, linesOf(event.title, font, textWidth));
    const above = isNew ? (days.length > 0 ? DAY_GAP : 0) + lineOf(small) + NAME_GAP : ROW_GAP;
    left -= above + lines * lineOf(font) + (under ? lineOf(small) : 0);
    if (left < 0) break;
    if (isNew) days.push({ day, name: dayText(day, now), rows: [] });
    days.at(-1)!.rows.push({ event, time: wide ? time : '', lines, under });
  }
  return { look: 'list' as const, font, small, timeWidth, days, note: note === true };
}

/** One event, whole if it can be: first its place gives way, then the size of its title. */
function oneCard({ width, height }: Room, event: PlannedEvent, options: AgendaOptions, now: number): AgendaCard {
  const small = smallOf(width);
  const texts = whenTexts(event, now, options.format);
  const when = texts.find(text => widthOf(DOT + text, small) <= width) ?? texts[texts.length - 1];
  const one = (font: number, lines: number, place?: string): AgendaCard & { look: 'one' } => ({ look: 'one', font, small, event, when, lines, place });
  const place = options.place ? (event.place ?? undefined) : undefined;
  for (const [shown, least] of place === undefined ? ([[undefined, MIN_FONT]] as const) : ([[place, GOOD_ONE], [undefined, MIN_FONT]] as const)) {
    const rest = height - lineOf(small) * (shown === undefined ? 1 : 2);
    for (let font = MAX_ONE; font >= least; font--) {
      const lines = linesOf(event.title, font, width);
      if (lines * lineOf(font) <= rest) return one(font, lines, shown);
    }
  }
  const lines = Math.floor((height - lineOf(small)) / lineOf(MIN_FONT));
  return lines > 0 ? one(MIN_FONT, lines) : { ...one(MIN_FONT, 1), when: undefined };
}
