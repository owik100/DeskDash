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

export const READY_HEIGHT = 30;
export const READY_GAP = 6;
/** Between the time with its buttons and the ready times beside them. */
export const READY_ASIDE = 12;
/** Under the buttons they go on a card at least this high without them. */
const READY_UNDER_FROM = 100;
/** Beside them only from here: every 3 columns wide card has them, whatever the phone, and no 2 columns wide one. */
const READY_BESIDE_FROM = 200;
const READY_WIDTH = { min: 46, max: 72 };
/** The time stays at least this big next to them: with the buttons under it, or beside it, where it is all in one line. */
const MIN_TIME_WITH_READY = { under: 24, right: 34 };

export interface ReadyTimes {
  place: 'under' | 'beside' | 'none';
  /** Beside: the width of one, and of all of them. */
  button: number;
  width: number;
  /** What is left for the time and its buttons. */
  room: { width: number; height: number };
}

/**
 * Where the ready times of a timer have buttons: in a row under the rest on a tall card, else in columns beside it on a
 * wide one. They never cost one of the `buttons` of the time; with no room for them a tap on the time takes the next.
 */
export function readyTimes(room: { width: number; height: number }, count: number, widest: string, buttons: number): ReadyTimes {
  const none: ReadyTimes = { place: 'none', button: 0, width: 0, room };
  if (count < 2) return none;
  const under = READY_HEIGHT + BUTTON_GAP;
  if (room.height >= READY_UNDER_FROM + under) return { ...none, place: 'under', room: { width: room.width, height: room.height - under } };

  const rows = Math.min(count, Math.floor((room.height + READY_GAP) / (READY_HEIGHT + READY_GAP)));
  if (rows < 1 || room.width < READY_BESIDE_FROM) return none;
  const columns = Math.ceil(count / rows);
  const gaps = (columns - 1) * READY_GAP;
  const button = Math.max(READY_WIDTH.min, Math.min(READY_WIDTH.max, Math.floor((room.width / 3 - gaps) / columns)));
  const width = columns * button + gaps;
  const rest = { width: room.width - width - READY_ASIDE, height: room.height };
  const card = timeCard(rest, widest, buttons);
  if (card.place === 'none' || card.buttons < buttons || card.size < MIN_TIME_WITH_READY[card.place]) return none;
  return { place: 'beside', button, width, room: rest };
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

export const PICTURE_GAP = 6;
/** Beside the time a picture is at least this big, for which the time gets smaller. */
const MIN_BESIDE = 26;
const MAX_PICTURE = 64;
/** The time gives way down to these sizes: with the buttons under it, or beside them, where it is all in one line. */
const MIN_TIME_WITH_PICTURE = { under: 22, right: 34 };
/** On a card without buttons the picture goes over the time, when the card is this much taller than the time. */
const MIN_ABOVE = 36;
const MAX_ABOVE = 48;

export interface PicturedCard {
  card: TimeCard;
  /** Size of the picture; 0: no room for it. */
  picture: number;
}

/**
 * The card with a picture before the time (over it on a card without buttons), as high as the digits where there is
 * width to spare. It never costs a button or a row: only the time gets smaller, and where it would get too small there
 * is no picture.
 */
export function withPicture(room: { width: number; height: number }, card: TimeCard, widest: string): PicturedCard {
  const lineOf = (size: number) => Math.round(size * TIME_LINE);
  if (card.place === 'none') {
    const over = Math.floor(room.height - lineOf(card.size) - PICTURE_GAP);
    return { card, picture: over >= MIN_ABOVE ? Math.min(over, room.width, MAX_ABOVE) : 0 };
  }
  // One button on a short card: the time needs all the rest.
  if (card.place === 'right' && card.buttons === 1) return { card, picture: 0 };

  const across = Math.floor(card.place === 'under' ? room.width : room.width - card.buttons * (card.button + BUTTON_GAP));
  const em = timeWidth(widest);
  const spare = Math.floor(across - card.size * em) - PICTURE_GAP;
  const wanted = Math.min(MAX_PICTURE, Math.max(MIN_BESIDE, Math.min(spare, lineOf(card.size))));
  const size = Math.min(card.size, Math.floor((across - wanted - PICTURE_GAP) / em));
  if (size < MIN_TIME_WITH_PICTURE[card.place]) return { card, picture: 0 };
  const picture = Math.min(wanted, lineOf(size));
  return { card: { ...card, size, free: card.free + (card.place === 'under' ? lineOf(card.size) - lineOf(size) : 0) }, picture };
}

/** The picture of a message over the screens (components/timer-alerts.tsx), and the least its text keeps beside it. */
export const ALERT_PICTURE = 40;
const MIN_ALERT_TEXT = 88;

/** Whether a message `width` wide inside its edges has room for a picture beside its text and buttons (their texts). */
export function alertHasPicture(width: number, buttons: readonly string[], gap: number): boolean {
  // About 8.5 for a letter, and the button's own edges.
  const taken = buttons.reduce((sum, text) => sum + text.length * 8.5 + 30 + gap, 0);
  return width - taken - ALERT_PICTURE - gap >= MIN_ALERT_TEXT;
}
