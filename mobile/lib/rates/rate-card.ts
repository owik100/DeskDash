/**
 * Where the rate widget puts its parts on a card of any size: the pair, the rate, its change, what it is of, the chart.
 * The air widget has the same parts: the city, the index, its level, the dust, the next hours.
 * No React here: tested under Node (rate-card.test.ts) on the sizes of real cards.
 */

export interface Room {
  width: number;
  height: number;
}

/** What there is to show; the widths of the texts decide what fits. */
export interface RateTexts {
  pair: string;
  /** The coin has an icon, to go before the pair. */
  icon?: boolean;
  rate: string;
  /** Left out: not known, or turned off. */
  change?: string;
  /** The days the change is over, after it where there is room. */
  period?: string;
  /** What the rate is of and from when, the longest first. */
  notes: readonly string[];
  /** Under the chart: how long it is, and the lowest and the highest rate. */
  span?: string;
  spread?: string;
}

export interface ChartPart extends Room {
  /** Beside the texts on a wide, low card. */
  at: 'beside' | 'under';
  /** A line under it (not counted in its height): only its span, or the lowest and the highest rate too. */
  caption: 'both' | 'span' | 'none';
}

export interface RateCard {
  /** The width of the texts. */
  width: number;
  /** Font sizes of the rate and of the rest. */
  rate: number;
  text: number;
  /** Off only where there is no room for two lines. */
  pair: boolean;
  /** The size of the icon before the pair; 0: none, or it would push out something that says more. */
  icon: number;
  /** At the right of the pair, or in a line under the rate. */
  change: 'beside' | 'under' | 'none';
  /** Whether its days fit after it. */
  period: boolean;
  /** The line under the rate; undefined: no room. */
  note: string | undefined;
  chart: ChartPart | undefined;
}

export const lineOf = (font: number) => Math.ceil(font * 1.25);
export const rateLineOf = (font: number) => Math.ceil(font * 1.15);
/** Between the texts and the chart, under them or beside them. */
export const PART_GAP = 8;
export const SIDE_GAP = 14;
/** Between the pair and the change beside it. */
export const TEXT_GAP = 6;
/** Between the icon and the pair. */
export const ICON_GAP = 5;

const MIN_RATE = 10;
/** The least the rate gets before the change or the pair may take a line. */
const GOOD_RATE = 13;
const MAX_RATE = 44;
/** The least height of a chart, and the one that lets a line of text have its place. */
const MIN_CHART = 28;
const GOOD_CHART = 40;
/** Wide and low: the chart goes beside the texts. */
const BESIDE = { from: 240, below: 100, share: 0.45, most: 190 };

const between = (min: number, n: number, max: number) => Math.floor(Math.min(max, Math.max(min, n)));

/** The width of a text in px, a little generous: digits are all as wide. */
export function widthOf(text: string, font: number): number {
  let ems = 0;
  for (const c of text) ems += /\d/.test(c) ? 0.62 : /[.,:· ]/.test(c) ? 0.32 : /[A-Z%–]/.test(c) ? 0.76 : /[▲▼●]/.test(c) ? 0.9 : 0.58;
  return ems * font;
}

/** The change with its days, as wide as it is drawn. */
export const withPeriod = (texts: Pick<RateTexts, 'change' | 'period'>) => `${texts.change} ${texts.period}`;

/** @param chart Whether there is a history to draw. */
export function rateCard(room: Room, texts: RateTexts, chart: boolean): RateCard {
  const plain = layout(room, texts, chart, false, false);
  if (!texts.icon) return plain;
  // With the icon the change may go under the rate, if the card has a line for it.
  return [false, true].map(under => layout(room, texts, chart, true, under)).find(card => card.icon > 0 && losesNothing(card, plain)) ?? plain;
}

/** Whether the card says all that the other does, with its number about as big. Only the line under the chart may go: the change says its days too. */
function losesNothing(card: RateCard, other: RateCard): boolean {
  return (
    (card.change !== 'none' || other.change === 'none') &&
    (card.period || !other.period) &&
    (card.note !== undefined || other.note === undefined) &&
    card.chart?.at === other.chart?.at &&
    card.rate >= other.rate * 0.85
  );
}

/** @param changeUnder The change goes under the rate, also where it would fit beside the pair. */
function layout(room: Room, texts: RateTexts, chart: boolean, withIcon: boolean, changeUnder: boolean): RateCard {
  const { width, height } = room;
  const text = between(11, Math.min(height * 0.09, width * 0.075), 14);
  const line = lineOf(text);
  const beside = chart && width >= BESIDE.from && height < BESIDE.below && height >= MIN_CHART;
  const left = beside ? Math.floor(Math.min(width * BESIDE.share, BESIDE.most)) : width;

  const pair = height >= line + rateLineOf(GOOD_RATE);
  const top = pair ? line : 0;
  // As high as the line lets it.
  const size = text + 2;
  const icon = withIcon && pair && size + ICON_GAP + widthOf(texts.pair, text) <= left ? size : 0;
  const pairWidth = widthOf(texts.pair, text) + (icon > 0 ? icon + ICON_GAP : 0);
  const besidePair = (change: string) => pairWidth + TEXT_GAP + widthOf(change, text) <= left;
  const nextToPair = !changeUnder && pair && texts.change !== undefined && besidePair(texts.change);
  const underRate = !nextToPair && texts.change !== undefined && height - top - line >= rateLineOf(GOOD_RATE);
  const change = nextToPair ? 'beside' : underRate ? 'under' : 'none';
  const full = withPeriod(texts);
  const period = texts.period !== undefined && (nextToPair ? besidePair(full) : underRate && widthOf(full, text) <= left);
  const taken = top + (underRate ? line : 0);

  const fits = (font: number) => {
    let size = Math.min(MAX_RATE, Math.floor(font));
    while (size > MIN_RATE && widthOf(texts.rate, size) > left) size--;
    return Math.max(MIN_RATE, size);
  };

  let under = chart && !beside;
  let rate = fits(under ? Math.max(18, height * 0.2) : (height - taken) / 1.15);
  let rest = height - taken - rateLineOf(rate);
  if (under && rest - PART_GAP < MIN_CHART) {
    // Too low for a chart: its room goes to the rate.
    under = false;
    rate = fits((height - taken) / 1.15);
    rest = height - taken - rateLineOf(rate);
  }

  const fitting = texts.notes.find(note => widthOf(note, text) <= left);
  const note = rest - line >= (under ? PART_GAP + GOOD_CHART : 0) ? fitting : undefined;
  if (note !== undefined) rest -= line;

  let part: ChartPart | undefined;
  if (beside) {
    part = { at: 'beside', width: width - left - SIDE_GAP, height, caption: 'none' };
  } else if (under) {
    const own = rest - PART_GAP;
    const captioned = texts.span !== undefined && own - line >= GOOD_CHART && widthOf(texts.span, text) <= width;
    const both = captioned && texts.spread !== undefined && widthOf(texts.span!, text) + 2 * TEXT_GAP + widthOf(texts.spread, text) <= width;
    part = { at: 'under', width, height: own - (captioned ? line : 0), caption: both ? 'both' : captioned ? 'span' : 'none' };
  }
  return { width: left, rate, text, pair, icon, change, period, note, chart: part };
}
