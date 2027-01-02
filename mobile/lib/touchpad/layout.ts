import type { MouseButton, MouseStep } from '../protocol/types';
import type { PadZone } from './pad.ts';

/** Where the parts of a touchpad are on a card. No React here: tested under Node (pad.test.ts). */

export const BUTTON_GAP = 6;
/** With less room than this it is only the pad: a tap clicks there. */
const BUTTONS_FROM = { width: 130, height: 100 };

export interface PadLayout {
  /** The pad is as wide as the card. */
  padHeight: number;
  /** 0: no buttons. */
  buttonHeight: number;
  /** From the left. */
  buttons: readonly { button: MouseButton; left: number; width: number }[];
}

export function padLayout({ width, height }: { width: number; height: number }, withButtons: boolean): PadLayout {
  if (!withButtons || width < BUTTONS_FROM.width || height < BUTTONS_FROM.height) return { padHeight: height, buttonHeight: 0, buttons: [] };
  const buttonHeight = Math.round(Math.min(64, Math.max(34, height * 0.2)));
  const middle = Math.round(Math.min(90, width * 0.2));
  const side = (width - middle - 2 * BUTTON_GAP) / 2;
  return {
    padHeight: height - buttonHeight - BUTTON_GAP,
    buttonHeight,
    buttons: [
      { button: 'left', left: 0, width: side },
      { button: 'middle', left: side + BUTTON_GAP, width: middle },
      { button: 'right', left: side + middle + 2 * BUTTON_GAP, width: side },
    ],
  };
}

/** What a finger at this place touches; between two parts the nearer one. */
export function zoneAt(layout: PadLayout, width: number, x: number, y: number): PadZone | undefined {
  const half = BUTTON_GAP / 2;
  const height = layout.padHeight + (layout.buttonHeight > 0 ? layout.buttonHeight + BUTTON_GAP : 0);
  if (x < 0 || y < 0 || x > width || y > height) return undefined;
  if (layout.buttonHeight === 0 || y < layout.padHeight + half) return 'pad';
  return layout.buttons.find(b => x < b.left + b.width + half)?.button ?? 'right';
}

/** What a step is in words, for the demo, where there is no PC to look at; undefined: nothing to say. */
export function stepText(step: MouseStep): string | undefined {
  switch (step.do) {
    case 'move':
      return 'Moving the pointer';
    case 'scroll':
      return 'Scrolling';
    case 'press':
      return `${step.button.charAt(0).toUpperCase()}${step.button.slice(1)} button`;
    case 'release':
      return undefined;
  }
}
