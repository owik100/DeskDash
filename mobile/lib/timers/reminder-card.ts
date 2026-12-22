/** Where a reminder puts its picture, texts and buttons on a card of any size. No React here (reminder-card.test.ts). */

export const CARD_GAP = 8;
const MIN_BUTTON = 32;
const MAX_BUTTON = 56;
/** Done over the two small buttons is as wide as both, so it may be a little lower. */
const MIN_WIDE = 28;
const MAX_SMALL = 44;
const MAX_PICTURE = 120;
/** More buttons come where the picture under them, and texts at the end of a row, keep at least this much width. */
const MIN_PICTURE = 40;
const MIN_TEXTS = 90;
/**
 * In a row the picture gets smaller, down to this, before a button goes: phones differ in width, and the same card
 * should have the same buttons on all of them. The texts keep room for "24 min · 3/8".
 */
const MIN_ROW_PICTURE = 32;
const MIN_ROW_TEXTS = 66;
/** With this much for the texts the buttons of a row may be bigger than the least size. */
const GOOD_ROW_TEXTS = 96;
/** The picture on a card of two columns, kept when the buttons could be bigger. */
const GOOD_PICTURE = 70;
/** Narrower than this: the picture and one line, and the card itself is the button. */
const BUTTON_FROM = 120;
/** Lower than this: a row, as the button would get too small over the texts. */
const STACK_FROM = 76;

export interface ReminderCard {
  /** side: picture, texts, buttons in a row; stack: the texts under the picture and the buttons; tap: no buttons. */
  place: 'side' | 'stack' | 'tap';
  /** 0: none, then the texts of a stack are over the buttons. */
  picture: number;
  /**
   * group: a wide Done over pause and reset; row: reset (unless by the texts), pause and Done side by side; one: only
   * Done, then holding the card pauses; none: the card is the button.
   */
  buttons: 'group' | 'row' | 'one' | 'none';
  /** Height of Done; 0: no buttons. */
  done: number;
  /** Size of pause and reset; 0: neither. */
  small: number;
  /** Where the reset of a row is: with the others, at the end of the texts, or nowhere. */
  reset: 'row' | 'texts' | 'none';
  /** Font sizes; name 0: not shown. */
  name: number;
  detail: number;
  /** Lines the name may take. */
  lines: number;
  /** Width of the texts. */
  texts: number;
}

type Buttons = Pick<ReminderCard, 'buttons' | 'done' | 'small' | 'reset'>;

export const lineOf = (font: number) => Math.ceil(font * 1.25);
const between = (min: number, n: number, max: number) => Math.floor(Math.min(max, Math.max(min, n)));

/** The width the buttons take. */
export function buttonsWidth({ buttons, done, small, reset }: Buttons): number {
  if (buttons === 'group') return 2 * small + CARD_GAP;
  if (buttons === 'row') return done + (reset === 'row' ? 2 : 1) * (small + CARD_GAP);
  return done;
}

/** Done over pause and reset in this room; undefined: too little of it. */
function group(width: number, height: number): Buttons | undefined {
  const small = between(0, Math.min((height - CARD_GAP) * 0.45, (width - CARD_GAP) / 2), MAX_SMALL);
  // In a low room the small ones keep their least size and Done gives way.
  const size = Math.max(small, width >= 2 * MIN_BUTTON + CARD_GAP ? MIN_BUTTON : 0);
  const done = Math.floor(Math.min(MAX_BUTTON, height - size - CARD_GAP));
  return size >= MIN_BUTTON && done >= MIN_WIDE ? { buttons: 'group', done, small: size, reset: 'none' } : undefined;
}

const row = (size: number, reset: Buttons['reset']): Buttons => ({ buttons: 'row', done: size, small: size, reset });
const one = (done: number): Buttons => ({ buttons: 'one', done, small: 0, reset: 'none' });

/** Picture, texts and buttons in a row. */
function side(width: number, height: number, art: boolean): ReminderCard {
  const full = art ? Math.floor(Math.min(height, width * 0.25, MAX_PICTURE)) : 0;
  /** The gaps: one before the buttons, one after the picture. */
  const gaps = (art ? 2 : 1) * CARD_GAP;
  const least = Math.min(Math.floor(height), MIN_BUTTON);
  const size = Math.min(Math.floor(height), between(MIN_BUTTON, Math.min(height * 0.6, width * 0.26), MAX_BUTTON));
  const room = width - full - gaps;
  const pictureWith = (b: Buttons) => Math.min(full, width - gaps - buttonsWidth(b) - MIN_ROW_TEXTS);

  const big = row(size, 'row');
  const choices = [
    group(Math.max(2 * MIN_BUTTON + CARD_GAP, room - GOOD_ROW_TEXTS), height),
    room - buttonsWidth(big) >= GOOD_ROW_TEXTS ? big : undefined,
    row(least, 'row'),
    row(least, 'none'),
  ];
  const buttons = choices.find((b): b is Buttons => b !== undefined && pictureWith(b) >= Math.min(full, MIN_ROW_PICTURE)) ?? one(size);
  const picture = buttons.buttons === 'one' ? full : pictureWith(buttons);
  const texts = width - picture - gaps - buttonsWidth(buttons);
  const name = between(12, Math.min(height * 0.2, texts / 7), 22);
  const detail = Math.max(11, Math.floor(name * 0.85));
  const lines = between(1, (height - lineOf(detail)) / lineOf(name), 2);
  return { place: 'side', picture, ...buttons, name, detail, lines, texts };
}

/** Only words: the name big, and the three buttons in a row under it. */
function plainStack(width: number, height: number): ReminderCard {
  const button = between(MIN_BUTTON, Math.min(height * 0.35, (width - 2 * CARD_GAP) / 3), MAX_BUTTON);
  const name = between(13, Math.min(height * 0.16, width / 8), 30);
  const detail = Math.max(12, Math.floor(name * 0.8));
  const lines = between(1, (height - button - CARD_GAP - lineOf(detail)) / lineOf(name), 2);
  return { place: 'stack', picture: 0, ...row(button, 'row'), name, detail, lines, texts: width };
}

/** `art`: with a picture. */
export function reminderCard({ width, height }: { width: number; height: number }, art = true): ReminderCard {
  if (width < BUTTON_FROM && !art) {
    const lines = between(0, (height - lineOf(11)) / lineOf(12), 3);
    return { place: 'tap', picture: 0, buttons: 'none', done: 0, small: 0, reset: 'none', name: lines > 0 ? 12 : 0, detail: 11, lines, texts: width };
  }
  if (width < BUTTON_FROM) {
    const detail = 11;
    const picture = Math.max(0, Math.floor(Math.min(width, height - lineOf(detail), MAX_PICTURE)));
    return { place: 'tap', picture, buttons: 'none', done: 0, small: 0, reset: 'none', name: 0, detail, lines: 0, texts: width };
  }

  const inOneRow = side(width, height, art);
  // Not lower than a stack needs, and all the buttons would not fit in the row: the stack has room for them.
  if (height < STACK_FROM || (width >= height * 2.2 && inOneRow.small > 0)) return inOneRow;
  if (!art) return plainStack(width, height);

  const name = between(13, Math.min(height * 0.13, width / 9), 22);
  const detail = Math.max(12, Math.floor(name * 0.85));
  const lines = height >= 160 ? 2 : 1;
  const top = Math.max(0, height - lines * lineOf(name) - lineOf(detail) - CARD_GAP);
  const size = Math.min(Math.floor(top), MIN_BUTTON);
  const inRow = row(size, width - size - CARD_GAP >= MIN_TEXTS ? 'texts' : 'none');
  const buttons =
    group(width - CARD_GAP - Math.min(top, GOOD_PICTURE), top) ??
    group(width - CARD_GAP - MIN_PICTURE, top) ??
    (width - CARD_GAP - buttonsWidth(inRow) >= MIN_PICTURE ? inRow : one(size));
  const picture = Math.floor(Math.min(top, width - CARD_GAP - buttonsWidth(buttons), MAX_PICTURE));
  return { place: 'stack', picture, ...buttons, name, detail, lines, texts: buttons.reset === 'texts' ? width - size - CARD_GAP : width };
}
