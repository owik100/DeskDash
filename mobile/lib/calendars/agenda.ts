/**
 * Calendars as the server sends them (DeskDash.Core CalendarReport), checked, put together into one list, its texts, and
 * where a card of any size puts them. Days are those of the device. No React here: tested under Node (agenda.test.ts).
 */
import { PaletteOrder, type PaletteName } from '../../constants/theme.ts';
import { clockText, type ClockFormat } from '../clock-text.ts';
import { MIN_LIST, ROW_GAP, fontOf, linesOf, smallOf } from '../feeds/feed.ts';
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
  /** The midnights of the first day all its events are known of, and of the day after the last one. */
  from?: number;
  until?: number;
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
  const [from, until] = [midnightOf(value.from), midnightOf(value.until)];
  return {
    ...(from !== undefined && until !== undefined ? { from, until } : {}),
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

/** Whether an event is on one of the days from the midnight `from` to the midnight `until`. */
const isIn = (event: CalendarEvent, from: number, until: number) => event.start < until && Math.max(event.start, event.end - 1) >= from;

/** The days every one of the calendars knows its events of. */
export function knownDays(calendars: readonly (Calendar | null)[]): { from: number; until: number } {
  return {
    from: Math.max(-Infinity, ...calendars.map(calendar => calendar?.from ?? -Infinity)),
    until: Math.min(Infinity, ...calendars.map(calendar => calendar?.until ?? Infinity)),
  };
}

/** The events of all the calendars that are not over, by day, those of whole days first. */
export function planned(calendars: readonly (Calendar | null)[], now: number): PlannedEvent[] {
  return withPast(calendars)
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
  /** Of today, and over by now: only among the plans of a day. */
  over?: boolean;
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
      /** Of the plans of a day: how many more there are than fit. */
      more?: number;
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
    // A wider card has bigger texts; they give way before the list does, or it would show less than a narrower one.
    for (let font = fontOf(room.width); font >= MIN_LIST; font--) {
      const list = listCard(room, events, { ...options, place }, now, font);
      if (list.days.reduce((sum, day) => sum + day.rows.length, 0) > 1) return list;
    }
  }
  return oneCard(room, next, options, now);
}

function listCard({ width, height }: Room, events: readonly PlannedEvent[], { place, format, note }: AgendaOptions, now: number, font = fontOf(width), from = now, most = 2): AgendaCard & { look: 'list' } {
  const small = Math.max(MIN_FONT, font - 2);
  const wide = width >= WIDE;
  const timeOf = (event: PlannedEvent) =>
    event.wholeDay ? 'All day' : from !== now ? timesOn(event, listedOn(event, from), now, format).time || 'All day' : isOn(event, now) ? 'Now' : timeText(event.start, format);
  const untilOf = (event: PlannedEvent) => {
    if (from === now) return untilText(event, now, format);
    const day = listedOn(event, from);
    return lastDayOf(event) > day || dayOf(event.start) < day ? timesOn(event, day, now, format).until : '';
  };
  const timeWidth = wide ? Math.ceil(Math.max(...events.map(event => widthOf(timeOf(event), small)))) : 0;
  const textWidth = width - MARK - MARK_GAP - (wide ? timeWidth + TIME_GAP : 0);

  let left = height - (note ? lineOf(small) + ROW_GAP : 0);
  const days: AgendaDay[] = [];
  for (const event of events) {
    const day = listedOn(event, from);
    const isNew = days.at(-1)?.day !== day;
    const time = timeOf(event);
    const under = [wide || event.wholeDay ? '' : time, untilOf(event), place ? (event.place ?? '') : ''].filter(Boolean).join(' · ');
    const lines = Math.min(most, linesOf(event.title, font, textWidth));
    const above = isNew ? (days.length > 0 ? DAY_GAP : 0) + lineOf(small) + NAME_GAP : ROW_GAP;
    left -= above + lines * lineOf(font) + (under ? lineOf(small) : 0);
    if (left < 0) break;
    if (isNew) days.push({ day, name: dayText(day, now), rows: [] });
    days.at(-1)!.rows.push({ event, time: wide ? time : '', lines, under });
  }
  return { look: 'list', font, small, timeWidth, days, note: note === true };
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

/** A day of the month: how many plans it has, by the calendars they are in. */
export interface MonthDay {
  /** Its midnight. */
  day: number;
  /** 1 to 31. */
  number: number;
  /** The calendars with something on this day, for a dot of each. */
  calendars: number[];
}

/** A page of a calendar: a month, or only a week. */
export interface MonthCard {
  look: 'month';
  span: PageSpan;
  /** The font size of the letters of the weekdays. */
  small: number;
  /** Of the name of the month, 0 where there is no room for it; and how far it is from the edge: over the first letter. */
  head: number;
  inset: number;
  /** "December 2026", or without the year where it does not fit; empty: no room. */
  name: string;
  /** "M", "T"... from the first day of the week; "Mon", "Tue"... over the wide days of a week. */
  weekdays: string[];
  /** Null: a day of another month. A week has them all. */
  weeks: (MonthDay | null)[][];
  cell: Room;
  /** Of all the weeks: the same on every page, so nothing moves from under a finger. */
  high: number;
  /** The width of each of the two arrows after the name; 0 where there is no name. */
  arrow: number;
  /** The font size of the numbers. */
  font: number;
  /** The width of the circle around today's number. */
  disc: number;
  /** The size of a dot, and how many fit under a number; 0: a month without calendars has none. */
  dot: number;
  dots: number;
  /** Whether the line about calendars that can't be read is at the bottom. */
  note: boolean;
  /** What comes next, where there is room for it. */
  list: (AgendaCard & { look: 'list' }) | undefined;
  /** Where that is, how much room it has, and beside the month how much lower it starts, to be in line with its name. */
  at: 'beside' | 'under';
  room: Room;
  drop: number;
}

export type WeekStart = 'monday' | 'sunday';
export type PageSpan = 'month' | 'week';

export interface PageOptions extends AgendaOptions {
  span: PageSpan;
  weekStart: WeekStart;
  /** Whether there are calendars, and so dots. */
  marks: boolean;
}

const MIN_ARROW = 26;
const MAX_ARROW = 40;

/** Between the month and the list, with a line in the middle. */
export const PART_GAP = { beside: 28, under: 21 };
export const DOT_GAP = 2;
/** The space between a number and its dots. */
export const DOTS_ABOVE = 1;

/** The least a day can have, with dots and without. */
const MIN_CELL = { width: 18, marked: 17, plain: 15 };
/** The height a day should have before the name of the month gets big. */
const GOOD_CELL = { marked: 24, plain: 20 };
const MAX_CELL: Record<PageSpan, Room> = { month: { width: 72, height: 58 }, week: { width: 130, height: 84 } };
/** A page with a list has days of this height at most: the rest is for the list. */
const LISTED_CELL: Record<PageSpan, number> = { month: 34, week: 44 };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The events of this month and later with those that are over, for the days behind. */
export function withPast(calendars: readonly (Calendar | null)[]): PlannedEvent[] {
  return calendars.flatMap((calendar, i) => (calendar?.events ?? []).map(event => ({ ...event, calendar: i })));
}

function dayWith(events: readonly PlannedEvent[], day: number): MonthDay {
  const next = dayOf(day, 1);
  const on = events.filter(event => isIn(event, day, next)).map(event => event.calendar);
  return { day, number: new Date(day).getDate(), calendars: [...new Set(on)].sort((a, b) => a - b) };
}

/** The seven days of the week of this time, those of the next month too. */
export function weekOf(events: readonly PlannedEvent[], now: number, start: WeekStart): MonthDay[] {
  const before = (new Date(now).getDay() - (start === 'monday' ? 1 : 0) + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => dayWith(events, dayOf(now, i - before)));
}

/** The weeks of the month of this time; a plan of several days is on each of them. */
export function weeksOf(events: readonly PlannedEvent[], now: number, start: WeekStart): (MonthDay | null)[][] {
  const [year, month] = [new Date(now).getFullYear(), new Date(now).getMonth()];
  const days = new Date(year, month + 1, 0).getDate();
  const before = (new Date(year, month, 1).getDay() - (start === 'monday' ? 1 : 0) + 7) % 7;
  const cells: (MonthDay | null)[] = Array.from({ length: before }, () => null);
  for (let number = 1; number <= days; number++) cells.push(dayWith(events, new Date(year, month, number).getTime()));
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** The font size of the line about calendars that can't be read, under a page. */
export const NOTE_FONT = MIN_FONT;

/** The texts over the days: the name of the month (0: none) and the letters of the weekdays. */
interface Head {
  small: number;
  head: number;
  height: number;
}

const headOf = (small: number, head: number): Head => ({ small, head, height: (head > 0 ? lineOf(head) + NAME_GAP : 0) + lineOf(small) });

/**
 * The texts over days this wide, the best first. They give way to the days: a page is given up only when the days do not
 * fit under the smallest, so a wider card never shows less than a narrower one, nor a month of six weeks less than others.
 */
function headsOf(width: number): Head[] {
  const small = smallOf(width);
  return [...(width >= 200 ? [headOf(small, 15)] : []), headOf(small, small), headOf(MIN_FONT, MIN_FONT), headOf(MIN_FONT, 0)];
}

/** How much lower than the name of the month the smaller name of a day starts, to stand on the same line. */
const dropOf = ({ head, small }: Head) => (head > 0 ? lineOf(head) - lineOf(small) : 0);

/**
 * A page of the month or of this week, with calendars (`marks`) a dot for each that has something on a day, and what comes
 * next beside or under it where there is room. Undefined: the card is too small for the days, so it shows something else.
 */
export function pageCard(room: Room, all: readonly PlannedEvent[], next: readonly PlannedEvent[], options: PageOptions, now: number): MonthCard | undefined {
  const { span, weekStart, marks } = options;
  const weeks = span === 'week' ? [weekOf(all, now, weekStart)] : weeksOf(all, now, weekStart);
  const width = room.width;
  const height = room.height - (options.note ? lineOf(NOTE_FONT) + ROW_GAP : 0);
  const listIn = (rest: Room) => {
    if (next.length === 0 || rest.width < WIDE / 2) return undefined;
    const list = listCard(rest, next, { ...options, note: false }, now);
    return list.days.length > 0 ? list : undefined;
  };

  /** The days in this room under the best head they fit with; undefined: too small. */
  const daysIn = (space: Room, most = MAX_CELL[span].height): { cell: Room; head: Head } | undefined => {
    const wide = Math.min(MAX_CELL[span].width, Math.floor(space.width / 7));
    if (wide < MIN_CELL.width) return undefined;
    // One line of days is not pulled apart on a high card.
    const highest = span === 'week' ? Math.min(most, Math.max(LISTED_CELL.week, Math.round(wide * 0.9))) : most;
    const heads = headsOf(wide * 7);
    const highOf = (head: Head) => Math.min(highest, Math.floor((space.height - head.height) / weeks.length));
    const size = marks ? 'marked' : 'plain';
    // A February of four weeks leaves room for the six another page can have (pageAt), as much as five do.
    const least = Math.max(MIN_CELL[size], span === 'week' ? 0 : Math.ceil((MIN_CELL[size] * 5) / weeks.length));
    const head = heads.find(h => highOf(h) >= GOOD_CELL[size]) ?? heads.find(h => h.head <= h.small && highOf(h) >= least);
    // Without the name only when it does not fit at all: it says more than bigger days.
    const named = head?.head === 0 ? (heads.find(h => h.head > 0 && h.head <= h.small && highOf(h) >= least) ?? head) : head;
    return named && { cell: { width: wide, height: highOf(named) }, head: named };
  };
  const made = ({ cell, head }: { cell: Room; head: Head }, at: 'beside' | 'under', rest: Room, list: MonthCard['list']): MonthCard => {
    const inset = Math.max(0, Math.floor((cell.width - widthOf('M', head.small)) / 2));
    const arrow = head.head === 0 ? 0 : Math.max(MIN_ARROW, Math.min(MAX_ARROW, cell.width));
    const names = WEEKDAYS.map(day => (span === 'week' && cell.width >= 34 ? day : day[0]));
    return {
      look: 'month',
      span,
      small: head.small,
      head: head.head,
      inset,
      name: head.head === 0 ? '' : nameOf(weeks, now, head.head, cell.width * 7 - inset - 2 * arrow),
      weekdays: weekStart === 'monday' ? [...names.slice(1), names[0]] : names,
      weeks,
      cell,
      high: cell.height * weeks.length,
      arrow,
      ...numbersIn(cell, marks, span),
      note: options.note === true,
      list,
      at,
      room: rest,
      drop: at === 'beside' ? dropOf(head) : 0,
    };
  };

  const beside = () => {
    const days = daysIn({ width: Math.min(width * 0.5, width - PART_GAP.beside - WIDE), height });
    if (!days) return undefined;
    const rest = { width: width - days.cell.width * 7 - PART_GAP.beside, height: height - dropOf(days.head) };
    const list = listIn(rest);
    return list && made(days, 'beside', rest, list);
  };
  const under = () => {
    const days = daysIn({ width, height }, LISTED_CELL[span]);
    if (!days) return undefined;
    const rest = { width, height: height - days.head.height - days.cell.height * weeks.length - PART_GAP.under };
    const list = rest.height > 0 ? listIn(rest) : undefined;
    return list && made(days, 'under', rest, list);
  };
  // A month goes beside the list on a card much wider than high; a week is one line, best over it.
  const listed = span === 'week' ? (under() ?? beside()) : ((width >= height * 1.25 ? beside() : undefined) ?? under());
  if (listed) return listed;
  const alone = daysIn({ width, height });
  return alone && made(alone, 'under', { width: 0, height: 0 }, undefined);
}

/** The midnight a page so many months or weeks after this one is named by: the first of the month, or the same day of the week. */
export function pageDay(span: PageSpan, page: number, now: number): number {
  const date = new Date(now);
  return span === 'week' ? dayOf(now, page * 7) : new Date(date.getFullYear(), date.getMonth() + page, 1).getTime();
}

/**
 * Another page in the place of `base`, the page of today: everything stays where it is, only the days are a little higher
 * or lower where the month has another number of weeks. In place of what comes next are the plans of its days.
 */
export function pageAt(base: MonthCard, page: number, all: readonly PlannedEvent[], options: Omit<PageOptions, 'span'>, now: number): MonthCard {
  const { weekStart, marks } = options;
  const at = pageDay(base.span, page, now);
  const weeks = base.span === 'week' ? [weekOf(all, at, weekStart)] : weeksOf(all, at, weekStart);
  const cell = { width: base.cell.width, height: Math.min(MAX_CELL[base.span].height, Math.floor(base.high / weeks.length)) };
  const days = weeks.flat().flatMap(day => day?.day ?? []);
  return {
    ...base,
    weeks,
    cell,
    ...numbersIn(cell, marks, base.span),
    name: base.head === 0 ? '' : nameOf(weeks, at, base.head, cell.width * 7 - base.inset - 2 * base.arrow),
    list: base.list && pageList(base.room, all, days[0], dayOf(days[days.length - 1], 1), options, now),
  };
}

/** The plans of the days from `from` to before `until`, as many as fit. */
function pageList(room: Room, all: readonly PlannedEvent[], from: number, until: number, options: AgendaOptions, now: number): AgendaCard & { look: 'list' } {
  const first = (event: PlannedEvent) => listedOn(event, from);
  const events = all
    .filter(event => isIn(event, from, until))
    .sort((a, b) => first(a) - first(b) || Number(b.wholeDay) - Number(a.wholeDay) || a.start - b.start || a.calendar - b.calendar || (a.title < b.title ? -1 : 1));
  const made = (place: boolean, font: number, lines: number) => listCard(room, events, { ...options, place, note: false }, now, font, from, lines);
  const usual = fontOf(room.width);
  const lists = [made(options.place, usual, 2), made(false, usual, 2), made(false, MIN_LIST, 1)];
  const list = lists.find(l => l.days.length > 0) ?? lists[2];
  return { ...list, more: events.length - list.days.reduce((sum, day) => sum + day.rows.length, 0) };
}

/** The longest of the names that fits. */
function nameOf(weeks: (MonthDay | null)[][], at: number, font: number, width: number): string {
  const names = monthNames(weeks, at);
  return names.find(name => widthOf(name, font) <= width) ?? names[names.length - 1];
}

/** The month of the days, the longest first: "December 2026", and of a week in two months "Dec 2026 – Jan 2027". */
function monthNames(weeks: (MonthDay | null)[][], now: number): string[] {
  const days = weeks.flat().flatMap(day => day?.day ?? []);
  const [first, last] = [new Date(days[0]), new Date(days[days.length - 1])];
  if (first.getMonth() === last.getMonth()) {
    const date = new Date(now);
    return [`${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`, MONTH_NAMES[date.getMonth()], MONTHS[date.getMonth()]];
  }
  const [a, b] = [MONTHS[first.getMonth()], MONTHS[last.getMonth()]];
  const years = first.getFullYear() === last.getFullYear() ? `${a} – ${b} ${last.getFullYear()}` : `${a} ${first.getFullYear()} – ${b} ${last.getFullYear()}`;
  return [years, `${a} – ${b}`];
}

/** The least a day takes for a finger to hit it, and not the one next to it. */
const TAP = { width: 22, height: 18 };

/** Whether a tap can choose a day of this page; on a smaller one the whole card is one button, for today. */
export const canPick = ({ cell }: Pick<MonthCard, 'cell'>) => cell.width >= TAP.width && cell.height >= TAP.height;

/** The plans of a day, those of whole days first; of today the ones that are over too, as its dots count them. */
export function plansOf(all: readonly PlannedEvent[], day: number): PlannedEvent[] {
  return all
    .filter(event => isIn(event, day, dayOf(day, 1)))
    .sort((a, b) => Number(b.wholeDay) - Number(a.wholeDay) || a.start - b.start || a.calendar - b.calendar || (a.title < b.title ? -1 : 1));
}

/** When an event is on this day: in the column of times, and how long it goes on. */
function timesOn(event: PlannedEvent, day: number, now: number, format: ClockFormat): { time: string; until: string } {
  const last = lastDayOf(event);
  const until = last > day ? `until ${weekday(last)} ${dateText(last)}` : event.wholeDay || event.end <= event.start ? '' : `until ${timeText(event.end, format)}`;
  if (event.wholeDay) return { time: 'All day', until };
  if (day === dayOf(now) && isOn(event, now) && event.end > now) return { time: 'Now', until };
  // One that began before and goes on after has the whole of this day.
  return { time: dayOf(event.start) === day ? timeText(event.start, format) : last > day ? 'All day' : '', until };
}

type ListCard = AgendaCard & { look: 'list' };

/**
 * The plans of one day. Until all of them fit, the places go first, then the size of the texts, then the second lines of
 * the titles, then all but the times and the titles; if they still don't, as many as can be, and the line with the day
 * says how many more there are.
 */
export function dayCard({ width, height }: Room, all: readonly PlannedEvent[], day: number, { place, format, note }: AgendaOptions, now: number): ListCard {
  const events = plansOf(all, day);
  const made = (font: number, shown: { place: boolean; lines: number; short?: boolean }): ListCard => {
    const small = Math.max(MIN_FONT, font - 2);
    const wide = width >= WIDE || shown.short === true;
    const times = events.map(event => {
      const { time, until } = timesOn(event, day, now, format);
      // Without the line under the title the end of one from the day before has only this place.
      return { time: time || (shown.short ? until.replace('until ', '–') : ''), until };
    });
    const timeWidth = wide ? Math.ceil(Math.max(0, ...times.map(({ time }) => widthOf(time, small)))) : 0;
    const textWidth = width - MARK - MARK_GAP - (timeWidth > 0 ? timeWidth + TIME_GAP : 0);
    const rows = events.map((event, i): AgendaRow => {
      const { time, until } = times[i];
      const under = shown.short ? '' : [wide ? '' : time, until, shown.place ? (event.place ?? '') : ''].filter(Boolean).join(' · ');
      return { event, time: wide ? time : '', lines: Math.min(shown.lines, linesOf(event.title, font, textWidth)), under, over: day === dayOf(now) && event.end <= now && event.start < now };
    });
    let left = height - (note ? lineOf(small) + ROW_GAP : 0) - lineOf(small) - NAME_GAP + ROW_GAP;
    const end = rows.findIndex(row => (left -= ROW_GAP + row.lines * lineOf(font) + (row.under ? lineOf(small) : 0)) < 0);
    const more = end < 0 ? 0 : rows.length - end;
    const name = dayText(day, now) + (more > 0 ? ` · ${more} more` : '');
    return { look: 'list', font, small, timeWidth, days: [{ day, name, rows: end < 0 ? rows : rows.slice(0, end) }], note: note === true, more };
  };

  const fonts = Array.from({ length: fontOf(width) - MIN_LIST + 1 }, (_, i) => fontOf(width) - i);
  const looks = [
    ...(place ? [made(fonts[0], { place: true, lines: 2 })] : []),
    ...fonts.map(font => made(font, { place: false, lines: 2 })),
    made(MIN_LIST, { place: false, lines: 1 }),
    made(MIN_LIST, { place: false, lines: 1, short: true }),
  ];
  // The first of those that show the most.
  return looks.reduce((best, look) => (look.more! < best.more! ? look : best));
}

/** Where a page shows the plans of a day: in place of what comes next, or of the whole page when there is no such part or more of them fit so. */
export function dayOnPage(page: MonthCard, room: Room, all: readonly PlannedEvent[], day: number, options: AgendaOptions, now: number): { whole: boolean; card: ListCard } {
  const whole = dayCard(room, all, day, options, now);
  const part = page.list && dayCard(page.room, all, day, { ...options, note: false }, now);
  return part && part.more! <= whole.more! ? { whole: false, card: part } : { whole: true, card: whole };
}

/** The numbers as big as a day allows, with room around two digits in the circle of today, and the dots under them. */
function numbersIn({ width, height }: Room, marks: boolean, span: PageSpan): Pick<MonthCard, 'font' | 'disc' | 'dot' | 'dots'> {
  const dot = !marks ? 0 : width >= 30 && height >= 32 ? 5 : height >= 20 ? 4 : 3;
  const most = Math.min(width - 1, height - 1 - (marks ? DOTS_ABOVE + dot : 0));
  let font = span === 'week' ? 24 : marks ? 16 : 18;
  while (font > 9 && Math.floor(font * DISC) > most) font--;
  return { font, disc: Math.min(most, Math.floor(font * DISC)), dot, dots: marks ? Math.floor((width - 1 + DOT_GAP) / (dot + DOT_GAP)) : 0 };
}

/** The circle of today in font sizes: two digits are 1.2 wide. */
const DISC = 1.75;

/** Today's date alone, for a card without calendars that is too small for the month. */
export interface TodayCard {
  look: 'today';
  small: number;
  weekday: string;
  font: number;
  date: string;
}

export function todayCard({ width, height }: Room, now: number): TodayCard {
  const small = smallOf(width);
  const date = new Date(now);
  const [day, month] = [date.getDate(), MONTH_NAMES[date.getMonth()]];
  const highest = Math.max(MIN_FONT, Math.min(40, Math.floor((height - lineOf(small)) / 1.25)));
  const sizeOf = (text: string) => {
    let font = highest;
    while (font > MIN_FONT && widthOf(text, font) > width) font--;
    return font;
  };
  const texts = [`${day} ${month}`, `${day} ${month.slice(0, 3)}`, String(day)];
  // The month goes before the day gets hard to read from a distance.
  const text = texts.find(t => sizeOf(t) >= Math.min(highest, 18) && widthOf(t, sizeOf(t)) <= width) ?? texts[2];
  const weekday = WEEKDAY_NAMES[date.getDay()];
  return { look: 'today', small, weekday: widthOf(weekday, small) <= width ? weekday : weekday.slice(0, 3), font: sizeOf(text), date: text };
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
