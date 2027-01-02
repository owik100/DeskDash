import type { ActionResult, MouseStep } from '../protocol/types';

/** At most this often, unless a button is pressed or let go: as often as the screen draws. */
const EVERY_MS = 12;
/** This many may be on their way: more would only wait on the PC, and the pointer would go on after the finger stopped. */
const MOST_FLYING = 3;
/** The PC takes at most 64 (MouseControl.MaxSteps). */
const MOST_STEPS = 32;

export interface MouseSender {
  push: (step: MouseStep) => void;
}

/**
 * Sends the steps of the mouse to the PC in their order, moves that wait put together: on a slow network the pointer takes
 * bigger steps, but does not fall behind. No React here: tested under Node (sender.test.ts).
 */
export function createMouseSender({
  send,
  onAnswer,
  after,
  now = Date.now,
}: {
  send: (steps: MouseStep[]) => Promise<ActionResult>;
  onAnswer: (result: ActionResult) => void;
  after: (ms: number, work: () => void) => () => void;
  now?: () => number;
}): MouseSender {
  let waiting: MouseStep[] = [];
  let flying = 0;
  let sentAt = -Infinity;
  let timer: (() => void) | undefined;

  const flush = () => {
    timer?.();
    timer = undefined;
    if (waiting.length === 0 || flying >= MOST_FLYING) return;
    const steps = waiting.slice(0, MOST_STEPS);
    waiting = waiting.slice(MOST_STEPS);
    flying++;
    sentAt = now();
    void send(steps).then(result => {
      flying--;
      // What was meant for before the connection was lost is not done after it.
      if (result.code === 'notConnected') waiting = [];
      onAnswer(result);
      next();
    });
  };

  const next = () => {
    if (waiting.length === 0 || timer || flying >= MOST_FLYING) return;
    const wait = sentAt + EVERY_MS - now();
    if (wait <= 0 || waiting.some(step => step.do === 'press' || step.do === 'release')) flush();
    else timer = after(wait, () => {
      timer = undefined;
      flush();
    });
  };

  return {
    push: step => {
      const before = waiting.at(-1);
      if ((step.do === 'move' || step.do === 'scroll') && before?.do === step.do) {
        waiting[waiting.length - 1] = { do: step.do, x: before.x + step.x, y: before.y + step.y };
      } else waiting.push(step);
      if (timer && (step.do === 'press' || step.do === 'release')) flush();
      else next();
    },
  };
}
