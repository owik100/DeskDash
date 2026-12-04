/**
 * Asks before the menu switches away from a page with unsaved changes (the editor). Switching sections unmounts the
 * page, so its changes would be lost without a word; closing the tab is asked by the page itself (beforeunload).
 */
let guard: (() => boolean) | undefined;

/** Sets the question; the returned function removes it. */
export function setLeaveGuard(next: () => boolean): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = undefined;
  };
}

/** Whether the menu may switch the page now. */
export function mayLeave(): boolean {
  return guard ? guard() : true;
}
