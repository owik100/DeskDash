/**
 * Where a stopwatch or a timer puts its time and buttons on a card of any size. No React here: tested under Node
 * (time-card.test.ts).
 */

/** Widths in parts of the font size, a little generous, so the time fits in every system font. */
const WIDTHS: Record<string, number> = { ':': 0.32, '.': 0.32 };
const DIGIT = 0.62;

export const TIME_LINE = 1.15;
export const BUTTON_GAP = 8;
const MAX_TIME = 96;
const MIN_BUTTON = 32;
const MAX_BUTTON = 52;
/** In a row beside its buttons the time stays at least this big, else buttons go. */
const MIN_TIME_IN_ROW = 20;
/** The time gives up room for a row under the buttons only down to this size. */
const MIN_TIME_OVER_ROW = 28;

/** The width of a time in parts of its font size. */
export function timeWidth(text: string): number {
  return [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? DIGIT), 0);
}

export interface TimeCard {
  /** The buttons under the time, at its right, or none: then a tap on the card starts and pauses, holding resets. */
  place: 'under' | 'right' | 'none';
  /** How many of the wanted buttons fit; when not all, only the main one (start and pause; holding it resets). */
  buttons: number;
  button: number;
  /** Font size of the time. */
  size: number;
  /** Height left under everything, for laps or ready times. */
  free: number;
}

export function timeCard(room: { width: number; height: number }, widest: string, buttons: number): TimeCard {
  const em = timeWidth(widest);
  const sizeIn = (width: number, height: number) => Math.floor(Math.min(width / em, height / TIME_LINE, MAX_TIME));

  const across = (room.width - (buttons - 1) * BUTTON_GAP) / buttons;
  const button = Math.floor(Math.min(across, MAX_BUTTON, Math.max(MIN_BUTTON, room.height * 0.32)));
  if (button >= MIN_BUTTON && room.height >= button + BUTTON_GAP + 28) {
    const size = sizeIn(room.width, room.height - button - BUTTON_GAP);
    return { place: 'under', buttons, button, size, free: Math.floor(room.height - Math.round(size * TIME_LINE) - button - BUTTON_GAP) };
  }

  const beside = Math.floor(Math.min(room.height, 44));
  if (beside >= 28) {
    for (const count of buttons > 1 ? [buttons, 1] : [1]) {
      const size = sizeIn(room.width - count * (beside + BUTTON_GAP), room.height);
      if (size >= MIN_TIME_IN_ROW) return { place: 'right', buttons: count, button: beside, size, free: 0 };
    }
  }
  return { place: 'none', buttons: 0, button: 0, size: Math.max(10, sizeIn(room.width, room.height)), free: 0 };
}

/**
 * timeCard with a row (a lap) kept free under the buttons where that leaves the time big enough. Without it a wider card
 * has bigger digits, no room for the row, and so fewer controls than a narrow one.
 */
export function timeCardWithRow(room: { width: number; height: number }, widest: string, buttons: number, row: number): TimeCard {
  const card = timeCard(room, widest, buttons);
  if (card.place !== 'under' || card.free >= row) return card;
  const smaller = timeCard({ width: room.width, height: room.height - row }, widest, buttons);
  return smaller.place === 'under' && smaller.size >= MIN_TIME_OVER_ROW ? { ...smaller, free: smaller.free + row } : card;
}

const MAX_CORNER = 44;
const CORNER_GAP = 6;

/**
 * The size of a picture in the top right corner of a card with a line of text (`line` high, `textWidth` wide) at the top
 * left and the time and its buttons centered under it: beside the time when it is narrow, else above it, never on the
 * digits, the buttons or the text.
 */
export function cornerSize(room: { width: number; height: number }, card: TimeCard, widest: string, line: number, textWidth: number): number {
  const over = line + Math.floor(card.free / 2);
  // The digits do not fill their line: a little of it over them is empty.
  const above = over + Math.floor(card.size * 0.15);
  const beside = Math.floor((room.width - card.size * timeWidth(widest)) / 2) - CORNER_GAP;
  const besideTime = Math.min(beside, over + Math.round(card.size * TIME_LINE));
  return Math.min(MAX_CORNER, room.width - textWidth - CORNER_GAP, Math.max(above, besideTime));
}
