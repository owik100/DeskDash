/**
 * The kinds of the head's mini widgets, the small widgets at the right of the dashboard's top bar: what each is,
 * for the phone (which draws them) and the admin panel (the editor's choice). The dashboard keeps them as a list,
 * `head: [{ kind, config? }]`. The server keeps any kind of a valid form, so a kind the app does not know is not in
 * this list and the app shows nothing for it. No React here: tested under Node (head-kinds.test.ts).
 */

import type { HeadWidget } from './types';

export interface HeadKind {
  /** Name in the dashboard file: `head: [{ kind }]`. */
  kind: string;
  /** For the editor's choice. */
  name: string;
  description: string;
}

/** Most mini widgets a dashboard keeps (the server refuses more). */
export const MAX_HEAD_WIDGETS = 4;

export const HeadKinds: readonly HeadKind[] = [
  {
    kind: 'clock',
    name: 'Clock',
    description: "The device's time, 24-hour or 12-hour.",
  },
  {
    kind: 'battery',
    name: 'Device battery',
    description: 'Charge of the device showing the dashboard, and whether it is charging.',
  },
  {
    kind: 'timer',
    name: 'Running timer',
    description: 'The timer or pomodoro that ends first, on whatever page it is, or a running stopwatch; a tap opens its page. Hidden while none runs.',
  },
];

/**
 * The connection dot: among the mini widgets, so it can be moved, but always there. A dashboard that does not name it has
 * it first. `{ "whenConnected": false }` leaves it out while the device is connected; it still shows when it is not.
 */
export const DOT_KIND = 'dot';

/** What the top bar holds, in order: the dashboard's mini widgets with the connection dot, once. */
export function headItems(head: readonly HeadWidget[] | undefined): HeadWidget[] {
  const items = (head ?? []).filter(w => w != null);
  const first = items.findIndex(w => w.kind === DOT_KIND);
  return first < 0 ? [{ kind: DOT_KIND }, ...items] : items.filter((w, i) => w.kind !== DOT_KIND || i === first);
}

/** Whether the dot shows while the device is connected. */
export function dotWhenConnected(widget: HeadWidget): boolean {
  return widget.config?.whenConnected !== false;
}

/** The kind with this name, or undefined for none, or one this version does not know. */
export function findHeadKind(kind: string | undefined): HeadKind | undefined {
  return HeadKinds.find(k => k.kind === kind);
}
