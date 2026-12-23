/**
 * Where the widget of a plan's limits puts them (two, or one on a plan without the other) on a card of any size. No
 * React here: tested under Node (limits-card.test.ts) on the sizes of real cards.
 */

export interface Room {
  width: number;
  height: number;
}

/** The two limits as bars: a line of text over a bar each. */
export interface BarsCard extends Room {
  as: 'bars';
  /** One under another, or side by side on a wide, low card. Width and height are of one limit. */
  place: 'stacked' | 'beside';
  /** "5h used" or "5h", the same for both. */
  name: 'used' | 'short';
  /** "reset 2h 10m", "2h 10m" or nothing. */
  left: 'reset' | 'short' | 'none';
  /** Font sizes of the percentage and of the rest. */
  percent: number;
  text: number;
  /** 0: no bars, only the texts: on a card one row high. */
  bar: number;
  /** Between the limits. */
  gap: number;
}

/** The two limits as rings with the percentage in the middle and a line under each. */
export interface RingsCard extends Room {
  as: 'rings';
  place: 'stacked' | 'beside';
  ring: number;
  /** Between the limits. */
  gap: number;
  stroke: number;
  percent: number;
  text: number;
  /** The time left: after the name in the line under the ring, or in a line of its own. */
  left: 'after' | 'under' | 'none';
}

/** Two rings, the shorter limit around the longer one, with their texts beside them, under them or inside. */
export interface NestedCard {
  as: 'nested';
  legend: 'beside' | 'under' | 'inside';
  /** The outer ring, and the inner one. */
  ring: number;
  inner: number;
  stroke: number;
  /** Between the rings and the texts. */
  gap: number;
  /** Width of the texts. */
  width: number;
  /** Font sizes of the percentage and of the rest. */
  percent: number;
  text: number;
  /** The time left: in a line under the percentage, after it, or none. */
  left: 'under' | 'after' | 'none';
}

/** Between the limits one under another; twice as much side by side. */
export const LIMIT_GAP = 8;
/** Between the parts of a line. */
export const TEXT_GAP = 6;
export const BAR_GAP = 3;
/** Rings smaller than this say less than bars. */
const RING_FROM = 44;
/** The same for one ring in another. */
const NESTED_FROM = 60;
const RING_MAX = 170;
/** Between the outer ring and the inner one. */
const NESTED_GAP = 3;
/** The mark of a ring before its name, and the space after it. */
export const MARK = 7;
export const MARK_GAP = 4;

export const lineOf = (size: number) => Math.ceil(size * 1.25);
/** The width of a text: letters and tabular digits are about 0.6 of the font size on average. */
const widthOf = (text: string, size: number) => Math.ceil(text.length * size * 0.6);

/** The smallest text but on the tightest card, and the lowest limit that has a bar under it. */
const SMALLEST = 9;
const BAR_FROM = lineOf(12) + BAR_GAP + 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The longest texts there can be, so the two lines and every minute look the same. */
const WIDEST = { percent: '100%', left: '23h 59m' };

export type LimitsLook = 'bars' | 'rings' | 'nested';

/** `names`: of the limits the plan has, one or two ("5h", "30d"). A look the room is too small for gives way to a simpler one. */
export function limitsCard(room: Room, look: LimitsLook, showLeft: boolean, names: readonly string[] = ['5h', '7d']): BarsCard | RingsCard | NestedCard {
  const count = names.length;
  const longest = names.reduce((a, b) => (b.length > a.length ? b : a), '');
  return (
    (look === 'nested' && count > 1 ? nestedCard(room, showLeft, longest) : undefined) ??
    (look === 'bars' ? undefined : ringsCard(room, showLeft, count, longest)) ??
    barsCard(room, showLeft, count, longest)
  );
}

function nestedCard(room: Room, showLeft: boolean, name: string): NestedCard | undefined {
  const strokeOf = (ring: number) => clamp(Math.round(ring * 0.08), 4, 9);
  const card = (legend: NestedCard['legend'], ring: number, rest: Pick<NestedCard, 'width' | 'percent' | 'text' | 'left'>): NestedCard => {
    const stroke = strokeOf(ring);
    return { as: 'nested', legend, ring, stroke, inner: ring - 2 * (stroke + NESTED_GAP), gap: legend === 'beside' ? 2 * LIMIT_GAP : LIMIT_GAP, ...rest };
  };
  const text = 11;

  // Beside: a line with the name and the percentage for each, the time left under it.
  const leftHeight = showLeft ? lineOf(text) : 0;
  const percent = clamp(Math.floor((Math.floor((room.height - LIMIT_GAP) / 2) - leftHeight) / 1.25), 11, 22);
  const besideWidth = Math.max(MARK + MARK_GAP + widthOf(name, 13) + MARK_GAP + widthOf(WIDEST.percent, percent), showLeft ? widthOf(WIDEST.left, text) + MARK + MARK_GAP : 0);
  const beside = Math.floor(Math.min(room.height, room.width - besideWidth - 2 * LIMIT_GAP, RING_MAX));

  // Under: one line for each, with the time left after the percentage where it fits.
  const lineWidth = (left: boolean) => MARK + MARK_GAP + widthOf(`${name} ${WIDEST.percent}${left ? ` · ${WIDEST.left}` : ''}`, text);
  const under = Math.floor(Math.min(room.width, room.height - LIMIT_GAP - 2 * lineOf(text), RING_MAX));

  // Inside: only the names and percentages, two lines in the circle the inner ring leaves.
  const inside = Math.floor(Math.min(room.width, room.height, RING_MAX));
  const hole = inside - 4 * strokeOf(inside) - 2 * NESTED_GAP - 2;
  const insideText = [16, 15, 14, 13, 12, 11, 10, 9].find(size => Math.hypot(widthOf(`${name} ${WIDEST.percent}`, size), 2 * lineOf(size)) <= hole);

  // Outside unless that costs the rings much of their size.
  const outside = Math.max(beside, under);
  if (outside >= NESTED_FROM && (outside >= inside * 0.7 || insideText === undefined)) {
    if (beside >= under) return card('beside', beside, { width: besideWidth, percent, text: Math.min(13, percent), left: showLeft ? 'under' : 'none' });
    if (lineWidth(false) <= room.width) {
      const left = showLeft && lineWidth(true) <= room.width;
      return card('under', under, { width: lineWidth(left), percent: text, text, left: left ? 'after' : 'none' });
    }
  }
  if (inside < NESTED_FROM || insideText === undefined) return undefined;
  return card('inside', inside, { width: hole, percent: insideText, text: insideText, left: 'none' });
}

function barsCard(room: Room, showLeft: boolean, count: number, longest: string): BarsCard {
  const beside = count > 1 && room.height < 60 && room.width >= 240;
  const width = beside ? Math.floor((room.width - 2 * LIMIT_GAP) / 2) : room.width;
  // On a low card the percentages, in the colors of their levels, say more than bars under tiny ones.
  const bars = beside || (count > 1 ? (room.height - LIMIT_GAP) / 2 : room.height) >= BAR_FROM;
  const gap = beside ? 2 * LIMIT_GAP : bars ? LIMIT_GAP : 0;
  // More space between the limits than inside one, also on a tall card.
  const height = beside ? room.height : Math.min(72, count > 1 ? Math.floor((room.height - gap) / 2) : room.height);
  const bar = bars ? clamp(Math.round(height * 0.16), 3, 10) : 0;
  let percent = clamp(Math.floor((height - (bars ? bar + BAR_GAP : 0)) / 1.25), 8, 28);
  const sizes = () => clamp(Math.round(percent * 0.62), Math.min(SMALLEST, percent), 14);

  // The first form that fits; the percentage gets smaller only when even the shortest does not.
  const forms: [BarsCard['name'], BarsCard['left']][] = showLeft
    ? [['used', 'reset'], ['used', 'short'], ['short', 'short'], ['used', 'none'], ['short', 'none']]
    : [['used', 'none'], ['short', 'none']];
  const needed = ([name, left]: (typeof forms)[number]) =>
    widthOf(name === 'used' ? `${longest} used` : longest, sizes()) +
    TEXT_GAP +
    widthOf(WIDEST.percent, percent) +
    (left === 'none' ? 0 : TEXT_GAP + widthOf(left === 'reset' ? `reset ${WIDEST.left}` : WIDEST.left, sizes()));
  while (percent > SMALLEST && needed(['short', 'none']) > width) percent--;
  // A smaller percentage is worth it for the time left, down to where it is still the biggest text.
  if (showLeft) {
    const from = percent;
    while (percent > 14 && needed(['short', 'short']) > width) percent--;
    if (needed(['short', 'short']) > width) percent = from;
  }
  const [name, left] = forms.find(form => needed(form) <= width) ?? ['short', 'none'];
  return { as: 'bars', place: beside ? 'beside' : 'stacked', width, height, name, left, percent, text: sizes(), bar, gap };
}

function ringsCard(room: Room, showLeft: boolean, count: number, name: string): RingsCard | undefined {
  const text = 11;
  const under = lineOf(text) + 2;
  const beside = count > 1 ? { width: Math.floor((room.width - 2 * LIMIT_GAP) / 2), height: room.height } : room;
  const stacked = { width: room.width, height: Math.floor((room.height - LIMIT_GAP) / 2) };
  const ringIn = (cell: Room) => Math.floor(Math.min(cell.width, cell.height - under, RING_MAX));
  const place = ringIn(beside) >= ringIn(stacked) ? 'beside' : 'stacked';
  const cell = place === 'beside' ? beside : stacked;
  const ring = ringIn(cell);
  if (ring < RING_FROM) return undefined;
  return {
    as: 'rings',
    place,
    width: cell.width,
    height: cell.height,
    ring,
    gap: place === 'beside' ? 2 * LIMIT_GAP : LIMIT_GAP,
    stroke: clamp(Math.round(ring * 0.09), 4, 9),
    percent: Math.floor(ring * 0.24),
    text,
    left: !showLeft
      ? 'none'
      : widthOf(`${name} · ${WIDEST.left}`, text) <= cell.width
        ? 'after'
        : cell.height - ring - under >= lineOf(text) && widthOf(WIDEST.left, text) <= cell.width
          ? 'under'
          : 'none',
  };
}
