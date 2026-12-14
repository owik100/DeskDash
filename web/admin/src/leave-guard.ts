/**
 * Asks before the menu switches away from a page with unsaved changes (the editor). Switching sections unmounts the
 * page, so its changes would be lost without a word; closing the tab is asked by the page itself (beforeunload).
 */
let guard: (() => boolean) | undefined;
let leaving = false;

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

/**
 * Asks the page, as mayLeave does, before the panel itself reloads (the simulation's Reset demo). Once the user agrees,
 * the page doesn't ask again as it unloads (isLeaving).
 */
export function leaveNow(): boolean {
  leaving = mayLeave();
  return leaving;
}

/** Whether the user already agreed to leave the page (leaveNow). */
export function isLeaving(): boolean {
  return leaving;
}
