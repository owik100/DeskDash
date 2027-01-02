/**
 * A widget with several things to show one at a time (news feeds, channels), changed by a tap or by itself. No React
 * here: tested under Node (rotation.test.ts); the hook is widgets/use-rotation.ts.
 */

/** The data keys in these slots of a widget, in their order, each once. */
export function keysIn(slots: readonly string[], bind: Readonly<Record<string, string>>): string[] {
  return [...new Set(slots.flatMap(slot => bind[slot] || []))];
}

/** What comes by itself after this one: the next that has something (`has`, one for each); this one when no other does. */
export function nextWith(has: readonly boolean[], from: number): number {
  for (let step = 1; step < has.length; step++) {
    const next = (from + step) % has.length;
    if (has[next]) return next;
  }
  return from;
}
