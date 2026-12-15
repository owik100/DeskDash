/**
 * The kinds of the head slot, the micro widget in the dashboard's top bar: what each is, for the phone (which draws
 * it) and the admin panel (the editor's choice). The server keeps any kind of a valid form, so a kind the app does
 * not know is not in this list and the app shows nothing for it. No React here: tested under Node (head-kinds.test.ts).
 */

export interface HeadKind {
  /** Name in the dashboard file: `head: { kind }`. */
  kind: string;
  /** For the editor's choice. */
  name: string;
  description: string;
}

export const HeadKinds: readonly HeadKind[] = [
  {
    kind: 'battery',
    name: 'Device battery',
    description: 'Charge of the device showing the dashboard, and whether it is charging.',
  },
];

/** The kind with this name, or undefined for none, or one this version does not know. */
export function findHeadKind(kind: string | undefined): HeadKind | undefined {
  return HeadKinds.find(k => k.kind === kind);
}
