/**
 * Where the weather widget puts its parts on a card of any size: the weather now, the next hours and the next days. No
 * React here: tested under Node (weather-card.test.ts) on the sizes of real cards.
 */

export interface Room {
  width: number;
  height: number;
}

/** How many hours and days there are to show. */
export interface Forecast {
  hours: number;
  days: number;
}

/** The weather now: the picture, the temperature, and texts by it. */
export interface NowPart extends Room {
  /** row: the picture at the left; column: one under another, in the middle. */
  place: 'row' | 'column';
  picture: number;
  /** Font size of the temperature, and of the texts. */
  temp: number;
  text: number;
  /** How many lines of text (the city, what the weather is) there is room for. */
  lines: number;
  /** The highest and the lowest temperature of the day: beside the temperature one over the other, or in a line under the texts. */
  range: 'beside' | 'under' | 'none';
}

/** Hours or days: columns side by side, or rows one under another, each this big. */
export interface ForecastPart extends Room {
  as: 'columns' | 'rows';
  count: number;
  picture: number;
  /** Font sizes of the hour or day, and of the temperature. */
  label: number;
  value: number;
}

/** The small readings of the weather now (feels like, wind): a label over a value each, in a grid of cells this big. */
export interface ReadingsPart extends Room {
  at: 'beside' | 'under';
  count: number;
  columns: number;
}

/** What the widget is set to show besides the forecast. */
export interface Extras {
  /** The big picture. */
  picture: boolean;
  /** How many small readings. */
  readings: number;
}

export interface WeatherCard {
  now: NowPart;
  /** Beside the weather now, or under it. */
  readings: ReadingsPart | undefined;
  hours: (ForecastPart & { at: 'beside' | 'under' }) | undefined;
  days: (ForecastPart & { at: 'beside' | 'under' }) | undefined;
}

/** Between the parts, and between the picture and the texts. */
export const PART_GAP = 8;
/** Between parts side by side. */
export const SIDE_GAP = 14;
/** Between the temperature and the range beside it. */
export const RANGE_GAP = 6;

export const lineOf = (font: number) => Math.ceil(font * 1.25);
export const tempLineOf = (font: number) => Math.ceil(font * 1.15);
/** Widths of "−12°" and of a high or a low such as "↓−12°" in parts of the font size, a little generous. */
export const TEMP_WIDTH = 2.35;
export const RANGE_WIDTH = 3.1;
/** The width of what the weather is ("Freezing rain") in parts of the font size. */
const TEXT_WIDTH = 7.3;

const between = (min: number, n: number, max: number) => Math.floor(Math.min(max, Math.max(min, n)));

/** Narrower than this: everything in one column in the middle. */
const COLUMN_BELOW = 120;
/** From this width, with room for three rows, the days are at the right of the rest; from the lesser one only on a card this high. */
const SPLIT_FROM = 440;
const LOW_SPLIT = { width: 300, from: 109, below: 230 };
const MIN_SIDE = 130;
/** Lower than a line of text under the temperature needs. */
const SMALL_BELOW = 46;
const MIN_NOW = 56;
const MIN_NOW_WIDTH = 150;
const MAX_PICTURE = 110;
const MAX_HOURS = 12;
const HOUR = { min: 35, best: 46 };
const DAY = { min: 40, best: 48 };
const ROW = { min: 22, best: 26, max: 40 };
/** Font sizes of a small reading, and its cell: as wide as "112 km/h". */
export const READING = { label: 11, value: 13, gap: 5 };
const CELL = { width: 60, best: 76, height: lineOf(READING.label) + lineOf(READING.value) };
/** Beside the readings the weather now keeps this much width; over them, with no days under it, this much height. */
const NOW_BESIDE = 170;
const NOW_OVER = 80;
const NO_EXTRAS: Extras = { picture: true, readings: 0 };

/** Columns of hours or days in this room, as many as fit; undefined: too low, or fewer than three. */
function columns(room: Room, count: number, size: { min: number; best: number }, temps: 1 | 2): ForecastPart | undefined {
  const label = between(11, room.height * 0.17, 13);
  const value = between(12, room.height * 0.2, Math.min(15, size.min / TEMP_WIDTH));
  const picture = Math.min(size.min - 6, Math.floor(room.height - lineOf(label) - lineOf(value) - (temps - 1) * lineOf(label)));
  if (picture < 16) return undefined;
  const roomy = Math.floor(room.width / size.best);
  const fits = Math.min(count, roomy >= 4 ? roomy : Math.floor(room.width / size.min));
  if (fits < 3) return undefined;
  return { as: 'columns', count: fits, width: Math.floor(room.width / fits), height: Math.floor(room.height), picture, label, value };
}

/** What a row holds: the letters of its hour or day, and one or two temperatures. */
const HOUR_ROW = { label: 1.3, temps: 1, gaps: 6 };
const DAY_ROW = { label: 2.9, temps: 2, gaps: 15 };

/** Rows of hours or days in this room, as many as fit. */
function rows(room: Room, count: number, holds: typeof HOUR_ROW): ForecastPart | undefined {
  const fits = Math.min(count, Math.max(Math.floor(room.height / ROW.best), Math.min(3, Math.floor(room.height / ROW.min))));
  if (fits < 1) return undefined;
  const height = between(ROW.min, room.height / fits, ROW.max);
  const sizes = (h: number) => ({ picture: between(16, h * 0.8, 28), label: between(11, h * 0.45, 14), value: between(12, h * 0.48, 15) });
  const wide = (s: ReturnType<typeof sizes>) => s.label * holds.label + s.picture + s.value * TEMP_WIDTH * holds.temps + holds.gaps;
  // On a narrow card all in the row gets smaller.
  let content = height;
  while (content > ROW.min && wide(sizes(content)) > room.width) content--;
  return { as: 'rows', count: fits, width: Math.floor(room.width), height, ...sizes(content) };
}

/** The picture at the left, the temperature and the texts at its right. */
function nowRow({ width, height }: Room, art: boolean): NowPart {
  const picture = art ? Math.floor(Math.min(height, width * (height >= 70 ? 0.4 : 0.36), MAX_PICTURE)) : 0;
  const across = art ? width - picture - PART_GAP : width;
  const text = between(11, Math.min(height * 0.16, across / TEXT_WIDTH), 15);
  const line = lineOf(text);
  const widest = across / TEMP_WIDTH;
  /** The temperature with this many lines under it. */
  const over = (lines: number, room = widest) => Math.floor(Math.min(room, (height - lines * line) / 1.15, 72));

  const lines = [2, 1, 0].find(n => over(n) >= 20) ?? 0;
  const plain = Math.max(14, over(lines));
  // The range goes where it leaves the temperature bigger; where it would make it too small, it does not show.
  const beside = 2 * tempLineOf(text) <= height - lines * line ? over(lines, (across - RANGE_GAP - RANGE_WIDTH * text) / TEMP_WIDTH) : 0;
  const under = lines === 2 ? over(3) : 0;
  const range = Math.max(beside, under) < 20 ? 'none' : beside >= under ? 'beside' : 'under';
  const temp = range === 'none' ? plain : Math.max(beside, under);
  return { place: 'row', width: Math.floor(width), height: Math.floor(height), picture, temp, text, lines, range };
}

/** On a narrow card: the picture over the temperature, then the texts where the card is tall. */
function nowColumn({ width, height }: Room, art: boolean): NowPart {
  const size = { width: Math.floor(width), height: Math.floor(height) };
  if (!art) {
    const text = 11;
    const all = Math.max(0, Math.min(3, Math.floor((height - tempLineOf(20)) / lineOf(text))));
    const temp = Math.floor(Math.min((height - all * lineOf(text)) / 1.15, width / TEMP_WIDTH, 40));
    return { place: 'column', ...size, picture: 0, temp, text, lines: Math.min(2, all), range: all === 3 ? 'under' : 'none' };
  }
  if (height < SMALL_BELOW) {
    const temp = between(13, height * 0.45, width / 2 / TEMP_WIDTH);
    const picture = Math.floor(Math.min(height, width - temp * TEMP_WIDTH - 4));
    return { place: 'row', ...size, picture, temp, text: 11, lines: 0, range: 'none' };
  }
  const text = 11;
  const lines = height >= 104 ? 2 : height >= 88 ? 1 : 0;
  const range = height >= 118;
  const rest = height - (lines + (range ? 1 : 0)) * lineOf(text);
  const picture = Math.floor(Math.min(width, rest * 0.58, 72));
  const temp = Math.floor(Math.min((rest - picture) / 1.15, width / TEMP_WIDTH, 34));
  return { place: 'column', ...size, picture, temp, text, lines, range: range ? 'under' : 'none' };
}

/** The weather now with the small readings at its right, as many as there is room for. */
function nowWithReadings(room: Room, extras: Extras): Pick<WeatherCard, 'now' | 'readings'> {
  const down = Math.min(extras.readings, Math.floor((room.height + READING.gap) / (CELL.height + READING.gap)));
  const across = room.width - NOW_BESIDE - SIDE_GAP;
  // One column where the card is high enough, two where that leaves some out and there is much room, or it is lower; four
  // in one line only on a low and long card.
  const roomy = extras.readings > down && across >= 2 * CELL.best + 50;
  const wanted = down >= 3 ? (roomy ? 2 : 1) : down === 2 ? 2 : 4;
  const columnCount = Math.min(wanted, extras.readings, Math.floor(across / CELL.width));
  if (down < 1 || columnCount < 1) return { now: nowRow(room, extras.picture), readings: undefined };
  const width = between(CELL.width, across / columnCount, CELL.best);
  return {
    now: nowRow({ width: room.width - columnCount * width - SIDE_GAP, height: room.height }, extras.picture),
    readings: { at: 'beside', count: Math.min(extras.readings, columnCount * down), columns: columnCount, width, height: CELL.height },
  };
}

export function weatherCard({ width, height }: Room, forecast: Forecast, extras: Extras = NO_EXTRAS): WeatherCard {
  if (width < COLUMN_BELOW) {
    const least = 132 + PART_GAP + 2 * ROW.best;
    if (height < least || forecast.hours === 0) {
      return { now: nowColumn({ width, height: Math.min(height, 190) }, extras.picture), readings: undefined, hours: undefined, days: undefined };
    }
    const now = nowColumn({ width, height: Math.min(168, Math.max(132, height * 0.5)) }, extras.picture);
    const hours = rows({ width, height: height - now.height - PART_GAP }, forecast.hours, HOUR_ROW);
    return { now, readings: undefined, hours: hours && { ...hours, at: 'under' }, days: undefined };
  }

  const split = width >= SPLIT_FROM ? height >= 3 * ROW.min : width >= LOW_SPLIT.width && height >= LOW_SPLIT.from && height < LOW_SPLIT.below;
  if (split && forecast.days >= 3) {
    const side = between(MIN_SIDE, width * 0.4, 320);
    const days = rows({ width: side, height }, forecast.days, DAY_ROW);
    const left = weatherCard({ width: width - side - SIDE_GAP, height }, { hours: forecast.hours, days: 0 }, extras);
    return { ...left, days: days && { ...days, at: 'beside' } };
  }

  const hourCount = Math.min(MAX_HOURS, forecast.hours);
  const hoursHeight = between(45, height * 0.36, 68);
  const under = height >= MIN_NOW + PART_GAP + hoursHeight ? columns({ width, height: hoursHeight }, hourCount, HOUR, 1) : undefined;
  if (!under) {
    const nowWidth = between(MIN_NOW_WIDTH, width * 0.42, 230);
    const beside = columns({ width: width - nowWidth - SIDE_GAP, height: Math.min(height, 84) }, hourCount, HOUR, 1);
    if (beside) {
      return { now: nowRow({ width: nowWidth, height }, extras.picture), readings: undefined, hours: { ...beside, at: 'beside' }, days: undefined };
    }
  }

  /** What is left for the weather now and the days. */
  const rest = under ? height - under.height - PART_GAP : height;
  const days = daysUnder(width, rest, forecast.days);
  const hours = under && { ...under, at: 'under' as const };
  const nowHeight = (from: number, taken: number) => Math.min(130, from - (taken > 0 ? taken + PART_GAP : 0));

  // A card too narrow for readings at the right of the weather now has two under it, where they cost neither the days
  // nor a big picture.
  if (extras.readings > 0 && width < NOW_BESIDE + SIDE_GAP + CELL.width) {
    const left = rest - CELL.height - PART_GAP;
    const fewer = daysUnder(width, left, forecast.days);
    const nowLeft = nowHeight(left, fewer?.taken ?? 0);
    if (days ? fewer !== undefined : nowLeft >= NOW_OVER) {
      const readings = { at: 'under' as const, count: Math.min(2, extras.readings), columns: 2, width: Math.floor(width / 2), height: CELL.height };
      return { now: nowRow({ width, height: nowLeft }, extras.picture), readings, hours, days: fewer && { ...fewer.part, at: 'under' } };
    }
  }

  const now = nowWithReadings({ width, height: nowHeight(rest, days?.taken ?? 0) }, extras);
  return { ...now, hours, days: days && { ...days.part, at: 'under' } };
}

/** The days under the rest: in rows where the card is tall enough or narrow, else in columns. */
function daysUnder(width: number, rest: number, count: number): { part: ForecastPart; taken: number } | undefined {
  // The weather now gives way to the days, but not all at once: a taller card has both bigger.
  const good = rest - PART_GAP - Math.max(MIN_NOW, Math.min(110, rest * 0.36));
  const space = good >= 3 * ROW.min ? good : rest - PART_GAP - MIN_NOW;
  // Fewer than three days are not worth a smaller picture of the weather now.
  const inRows = count >= 3 && space >= 3 * ROW.min ? rows({ width, height: space }, count, DAY_ROW) : undefined;
  if (width >= 5 * DAY.min && (!inRows || inRows.count < 4)) {
    const part = columns({ width, height: Math.min(space, 80) }, count, DAY, 2);
    if (part) return { part, taken: part.height };
  }
  return inRows && { part: inRows, taken: inRows.count * inRows.height };
}

/** The first text that fits the width at this font size, else the last one (it is cut then). */
export function fitting(texts: readonly string[], width: number, size: number): string {
  return texts.find(text => text.length * 0.56 * size <= width) ?? texts[texts.length - 1];
}
