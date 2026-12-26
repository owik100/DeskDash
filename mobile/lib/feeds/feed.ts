/**
 * A news feed as the server sends it (DeskDash.Core FeedReport), checked, its texts, and where a card of any size puts
 * them. No React here: tested under Node (feed.test.ts).
 */
import type { JsonValue } from '../protocol/types';
import { lineOf, widthOf, type Room } from '../rates/rate-card.ts';

/** Times in ms. */
export interface FeedItem {
  title: string;
  /** The article; null: the feed gives none, or not on the web. */
  link: string | null;
  /** When it was published; null: the feed does not say. */
  at: number | null;
}

export interface Feed {
  /** What the feed calls itself. */
  title: string;
  /** The newest first. */
  items: FeedItem[];
}

/** The slots of a widget's feeds, in the order they are shown. */
export const FEED_SLOTS = ['value', 'feed2', 'feed3', 'feed4', 'feed5'] as const;

/** The data keys of a widget's feeds, each once. */
export function feedKeysOf(bind: Readonly<Record<string, string>>): string[] {
  return [...new Set(FEED_SLOTS.flatMap(slot => bind[slot] || []))];
}

/** The feed that comes by itself after this one: the next with news (`news`, one for each feed); this one when no other has any. */
export function nextWithNews(news: readonly boolean[], from: number): number {
  for (let step = 1; step < news.length; step++) {
    const next = (from + step) % news.length;
    if (news[next]) return next;
  }
  return from;
}

const isObject = (value: JsonValue | undefined): value is Record<string, JsonValue> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The feed from a data value; null when there is none or the value is not one. */
export function readFeed(value: JsonValue | undefined): Feed | null {
  if (!isObject(value) || !Array.isArray(value.items)) return null;
  return {
    title: typeof value.title === 'string' ? value.title : '',
    items: value.items.flatMap(item => {
      if (!isObject(item) || typeof item.title !== 'string' || item.title === '') return [];
      const { title, link, at } = item;
      return [{ title, link: typeof link === 'string' && /^https?:\/\//i.test(link) ? link : null, at: typeof at === 'number' && Number.isFinite(at) ? at * 1000 : null }];
    }),
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How old an item is, "now", "5 min", "2 h", "3 d" or "1 y"; empty when the feed does not say. A time to come is now. */
export function ageText(at: number | null, now: number): string {
  if (at === null) return '';
  const age = now - at;
  if (age < MINUTE) return 'now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h`;
  if (age < 365 * DAY) return `${Math.floor(age / DAY)} d`;
  return `${Math.floor(age / (365 * DAY))} y`;
}

/**
 * The width of a headline in px, letter by letter as in Android's font, and a little more. widthOf is for short texts
 * and too wide for a sentence: a line left empty under each headline is a headline less in the list.
 */
function sentenceWidth(text: string, font: number): number {
  let ems = 0;
  for (const c of text) {
    ems += /[ ijlI.,:;'’|!]/.test(c) ? 0.26 : /[ftr()\-"„”]/.test(c) ? 0.35 : /[mMW—…%@]/.test(c) ? 0.88 : c === 'w' ? 0.75 : /\p{Lu}/u.test(c) ? 0.66 : /[\u2E80-\uFFFF]|\p{Extended_Pictographic}/u.test(c) ? 1.1 : 0.56;
  }
  return ems * font * 1.05;
}

/** How many lines the text takes, broken between words as the phone does it. */
export function linesOf(text: string, font: number, width: number): number {
  const space = sentenceWidth(' ', font);
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const wide = sentenceWidth(word, font);
    const next = used === 0 ? wide : used + space + wide;
    if (next <= width) {
      used = next;
      continue;
    }
    if (used > 0) lines++;
    // A word longer than a line goes on in the next ones.
    const more = Math.max(0, Math.ceil(wide / width) - 1);
    lines += more;
    used = wide - more * width;
  }
  return lines;
}

export interface FeedRow {
  item: FeedItem;
  /** Lines its headline gets; a longer one ends with "…". */
  lines: number;
  age: string;
}

export interface FeedCard {
  /** One headline, as big as it fits, or a list. */
  look: 'one' | 'list';
  /** Font sizes of the headlines and of the rest. */
  font: number;
  small: number;
  /**
   * The line at the top: the feed's name, on a card with one headline with its age. Undefined: none, or no room. Empty:
   * only what switches between several feeds.
   */
  top: string | undefined;
  /** Where a list has the ages: in a column at the right, or on a narrow card in a line under each headline. */
  ages: 'beside' | 'under';
  /** The width of that column; 0: none. */
  ageWidth: number;
  /** The headlines that fit, the newest first. */
  rows: FeedRow[];
}

/** Between two headlines, between the line at the top and the first (more where it is tapped to switch), and before the ages. */
export const ROW_GAP = 8;
export const TOP_GAP = 4;
export const SWITCH_GAP = 8;
export const AGE_GAP = 10;

const MIN_FONT = 11;
const MAX_ONE = 22;
/** From this width on the ages have a column of their own, and two lines are enough for a headline. */
const WIDE = 200;

/** The smallest titles of a list. */
export const MIN_LIST = 12;
/** The font size of the titles in a list. */
export const fontOf = (width: number) => between(MIN_LIST, width * 0.043, 15);
/** The font size of the line at the top and of the ages. */
export const smallOf = (width: number) => Math.max(MIN_FONT, fontOf(width) - 2);

/**
 * Whether a card with several feeds has the line that switches between them. By its size only, never by the headline: with
 * a line that comes and goes, a tap could lead to a feed with no way on.
 */
export function hasSwitch({ width, height }: Room): boolean {
  return height >= 100 || (width >= 120 && height >= lineOf(smallOf(width)) + SWITCH_GAP + 2 * lineOf(MIN_FONT));
}

const between = (min: number, n: number, max: number) => Math.floor(Math.min(max, Math.max(min, n)));

/** What a card of this size shows: a list when at least two headlines fit with their lines, else the newest one. */
export function feedCard(room: Room, feed: Feed, options: { source: boolean; age: boolean; several?: boolean }, now: number): FeedCard {
  const { width, height } = room;
  const items = feed.items.map(item => ({ item, age: options.age ? ageText(item.at, now) : '' }));
  const name = options.source && feed.title !== '' ? feed.title : undefined;
  const fixed = options.several === true && hasSwitch(room);
  const source = fixed ? (name ?? '') : options.several ? undefined : name;

  /** The headlines that fit in a list with texts of this size. */
  const listOf = (font: number): FeedCard => {
    const small = Math.max(MIN_FONT, font - 2);
    const wide = width >= WIDE;
    const ageWidth = wide ? Math.ceil(Math.max(0, ...items.map(({ age }) => (age ? widthOf(age, small) : 0)))) : 0;
    const textWidth = width - (ageWidth > 0 ? ageWidth + AGE_GAP : 0);
    const rows: FeedRow[] = [];
    let left = height - (source === undefined ? 0 : lineOf(small) + (fixed ? SWITCH_GAP : TOP_GAP));
    for (const { item, age } of items) {
      const lines = Math.min(wide ? 2 : 3, linesOf(item.title, font, textWidth));
      const gap = rows.length > 0 ? ROW_GAP : 0;
      const row = gap + lines * lineOf(font) + (!wide && age ? lineOf(small) : 0);
      if (row > left) break;
      rows.push({ item, lines, age });
      left -= row;
    }
    return { look: 'list', font, small, top: source, ages: wide ? 'beside' : 'under', ageWidth, rows };
  };
  // A wider card has bigger texts; they give way before the list does, or it would show less than a narrower one.
  for (let font = fontOf(width); font >= MIN_LIST; font--) {
    const list = listOf(font);
    if (list.rows.length > 1 || items.length === 0) return list;
  }

  // One headline: whole if it can be, so its size gives way first and then the line at the top.
  const { item, age } = items[0];
  const small = smallOf(width);
  const topHeight = lineOf(small) + (fixed ? SWITCH_GAP : TOP_GAP);
  const one = (size: number, line: string | undefined, lines: number): FeedCard => ({ look: 'one', font: size, small, top: line, ages: 'beside', ageWidth: 0, rows: [{ item, lines, age }] });
  const texts = [source, age].filter(Boolean).join(' · ');
  const top = fixed ? texts : options.several ? undefined : texts || undefined;
  for (const over of top === undefined ? [0] : fixed ? [topHeight] : [topHeight, 0]) {
    for (let size = MAX_ONE; size >= MIN_FONT; size--) {
      const lines = linesOf(item.title, size, width);
      if (lines * lineOf(size) <= height - over) return one(size, over > 0 ? top : undefined, lines);
    }
  }
  return one(MIN_FONT, fixed ? top : undefined, Math.max(1, Math.floor((height - (fixed ? topHeight : 0)) / lineOf(MIN_FONT))));
}
