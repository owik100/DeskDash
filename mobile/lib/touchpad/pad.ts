import type { MouseButton, MouseStep } from '../protocol/types';

/**
 * What fingers on the touchpad do with the PC's mouse, as on a laptop's. One finger moves the pointer, two scroll. A tap
 * clicks; with two fingers the right button, with three the middle one. A tap and then a drag drags, as does a finger on
 * the left button while another moves. No React here: tested under Node (pad.test.ts).
 */

export interface PadTouch {
  id: number;
  /** On the card, px. */
  x: number;
  y: number;
}

export type PadZone = 'pad' | MouseButton;

export interface PadOptions {
  /** What is at this place; undefined: nothing. */
  zoneAt: (x: number, y: number) => PadZone | undefined;
  /** How far the pointer goes for a slow finger, px for px. */
  speed: number;
  /** Two fingers scroll the other way: the page goes against them. */
  reversed?: boolean;
  onStep: (step: MouseStep) => void;
  /** Runs the work later; gives what calls it off. */
  after: (ms: number, work: () => void) => () => void;
}

/** A finger that went less than this has not moved: it may be a tap. */
const SLOP = 5;
/** A longer touch is no tap. */
const TAP_MS = 250;
/** After a tap its button stays down this long: a finger back sooner drags, or clicks twice. */
const DRAG_MS = 180;
/** A quick finger takes the pointer up to this many times further, for the whole screen in a stroke or two. */
const MORE = 3;
const MORE_PER_SPEED = 2;
/** Parts of a notch of the wheel for a px, and how many go at once: an old program does not see single ones. */
const WHEEL = 2.5;
const WHEEL_AT_ONCE = 30;

interface Finger extends PadTouch {
  zone: PadZone | undefined;
  startX: number;
  startY: number;
}

/** From the first finger on the pad until the last one leaves it. */
interface Gesture {
  since: number;
  /** The most fingers at once. */
  fingers: number;
  moved: boolean;
  /** It began right after a tap, whose button is still down. */
  drag: boolean;
  /** Which way two fingers scroll: one only, or the page would sway. */
  axis?: 'x' | 'y';
}

export interface Pad {
  /** All the fingers on the card now, also one that just came; without one that just left. `time` in ms. */
  touch: (touches: readonly PadTouch[], time: number) => void;
  /** Lets go of everything: the touch was taken away, or the card goes. */
  cancel: () => void;
}

export function createPad(options: PadOptions): Pad {
  const fingers = new Map<number, Finger>();
  /** How many hold each button: a finger on it, a tap. */
  const held = new Map<MouseButton, number>();
  let gesture: Gesture | undefined;
  /** Calls off letting go of a tap's button. */
  let tap: (() => void) | undefined;
  let last = 0;
  // What is less than a px, or than a turn of the wheel, waits for the next move.
  let rest = { x: 0, y: 0 };

  const press = (button: MouseButton) => {
    const holders = held.get(button) ?? 0;
    held.set(button, holders + 1);
    if (holders === 0) options.onStep({ do: 'press', button });
  };
  const release = (button: MouseButton) => {
    const holders = held.get(button) ?? 0;
    if (holders === 0) return;
    held.set(button, holders - 1);
    if (holders === 1) options.onStep({ do: 'release', button });
  };
  /** A click whose end waits for what the finger does next. */
  const tapLeft = () => {
    press('left');
    tap = options.after(DRAG_MS, () => {
      tap = undefined;
      release('left');
    });
  };

  const began = (time: number) => {
    if (!gesture) {
      gesture = { since: time, fingers: 1, moved: false, drag: tap !== undefined };
      tap?.();
      tap = undefined;
      rest = { x: 0, y: 0 };
      return;
    }
    gesture.fingers++;
    rest = { x: 0, y: 0 };
    // Two fingers after a tap are a gesture of their own.
    if (gesture.drag && !gesture.moved) {
      gesture.drag = false;
      release('left');
    }
  };

  const ended = (time: number) => {
    if (!gesture) return;
    const { since, fingers: most, moved, drag } = gesture;
    gesture = undefined;
    if (drag) release('left');
    if (moved || time - since > TAP_MS) return;
    if (most === 1) return tapLeft();
    const button = most === 2 ? 'right' : 'middle';
    press(button);
    release(button);
  };

  const moved = (dx: number, dy: number, ms: number) => {
    if (!gesture || (dx === 0 && dy === 0)) return;
    if (gesture.fingers > 1) {
      gesture.axis ??= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      // The page goes with the fingers, as on the phone: down with them is the wheel up.
      const turn = rest.y + (gesture.axis === 'y' ? dy : -dx) * (options.reversed ? -WHEEL : WHEEL);
      const whole = Math.trunc(turn / WHEEL_AT_ONCE) * WHEEL_AT_ONCE;
      rest.y = turn - whole;
      if (whole !== 0) options.onStep({ do: 'scroll', x: gesture.axis === 'x' ? whole : 0, y: gesture.axis === 'y' ? whole : 0 });
      return;
    }
    const gain = options.speed * (1 + Math.min(MORE, (Math.hypot(dx, dy) / Math.max(4, ms)) * MORE_PER_SPEED));
    const to = { x: rest.x + dx * gain, y: rest.y + dy * gain };
    const step = { x: Math.trunc(to.x), y: Math.trunc(to.y) };
    rest = { x: to.x - step.x, y: to.y - step.y };
    if (step.x !== 0 || step.y !== 0) options.onStep({ do: 'move', x: step.x, y: step.y });
  };

  return {
    touch: (touches, time) => {
      const onPad = (finger: Finger) => finger.zone === 'pad';
      const now = new Set(touches.map(t => t.id));
      for (const [id, finger] of fingers) {
        if (now.has(id)) continue;
        fingers.delete(id);
        if (finger.zone !== undefined && finger.zone !== 'pad') release(finger.zone);
        else if (onPad(finger) && ![...fingers.values()].some(onPad)) ended(time);
      }

      const moves: { dx: number; dy: number }[] = [];
      let far: { dx: number; dy: number } | undefined;
      for (const { id, x, y } of touches) {
        const finger = fingers.get(id);
        if (!finger) {
          const zone = options.zoneAt(x, y);
          fingers.set(id, { id, x, y, startX: x, startY: y, zone });
          if (zone === 'pad') began(time);
          else if (zone !== undefined) press(zone);
          continue;
        }
        if (!onPad(finger)) continue;
        const gone = { dx: x - finger.startX, dy: y - finger.startY };
        if (Math.hypot(gone.dx, gone.dy) > SLOP) far ??= gone;
        moves.push({ dx: x - finger.x, dy: y - finger.y });
        finger.x = x;
        finger.y = y;
      }

      if (gesture && moves.length > 0) {
        const mean = (of: 'dx' | 'dy') => moves.reduce((sum, move) => sum + move[of], 0) / moves.length;
        if (gesture.moved) moved(mean('dx'), mean('dy'), time - last);
        else if (far) {
          // From here on: the way until now was the finger settling, and would be a jump.
          gesture.moved = true;
          if (gesture.fingers > 1) gesture.axis = Math.abs(far.dx) > Math.abs(far.dy) ? 'x' : 'y';
        }
      }
      last = time;
    },
    cancel: () => {
      tap?.();
      tap = undefined;
      gesture = undefined;
      fingers.clear();
      for (const [button, holders] of held) if (holders > 0) options.onStep({ do: 'release', button });
      held.clear();
    },
  };
}
