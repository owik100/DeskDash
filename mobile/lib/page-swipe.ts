/**
 * When a drag over the dashboard changes the page, and how the page follows the finger. Plain values, px and px per ms,
 * with dx from where the finger went down; positive is to the right. Tested under Node (page-swipe.test.ts).
 */

/** The drag is a swipe from here on: a little more than a finger moves in a tap. */
export const SWIPE_START = 10;
/** Let go after this much, the page changes however slow the drag was. */
const SWIPE_FAR = 60;
/** A short, quick one changes it too. */
const FLICK_SPEED = 0.25;
/** Past the first and the last page the drag goes only this part of the way, so it is felt that there is no more. */
const EDGE = 0.25;

/** More to the side than up or down. */
export function swipeStarts(dx: number, dy: number): boolean {
  return Math.abs(dx) > SWIPE_START && Math.abs(dx) > Math.abs(dy);
}

/** Which way to go when the finger lifts: 1 the next page, -1 the one before, 0 stays. Moving back at the end takes it back. */
export function swipeStep(dx: number, vx: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= SWIPE_START) return 0;
  const quick = Math.abs(vx) >= FLICK_SPEED;
  const back = quick && vx > 0 !== dx > 0;
  if (back || (!quick && Math.abs(dx) < SWIPE_FAR)) return 0;
  return dx < 0 ? 1 : -1;
}

/** How far the page is drawn from its place: from where the swipe began, so it does not jump there. */
export function swipeOffset(dx: number, index: number, count: number): number {
  if (Math.abs(dx) <= SWIPE_START) return 0;
  const moved = dx - Math.sign(dx) * SWIPE_START;
  const to = index + (dx < 0 ? 1 : -1);
  return to >= 0 && to < count ? moved : moved * EDGE;
}
