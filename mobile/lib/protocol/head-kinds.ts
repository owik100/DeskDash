/**
 * The kinds of the head's mini widgets, the small widgets at the right edge of the dashboard's top bar: what each is,
 * for the phone (which draws them) and the admin panel (the editor's choice). The dashboard keeps them as a list,
 * `head: [{ kind, config? }]`. The server keeps any kind of a valid form, so a kind the app does not know is not in
 * this list and the app shows nothing for it. No React here: tested under Node (head-kinds.test.ts).
 */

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

/** The kind with this name, or undefined for none, or one this version does not know. */
export function findHeadKind(kind: string | undefined): HeadKind | undefined {
  return HeadKinds.find(k => k.kind === kind);
}
