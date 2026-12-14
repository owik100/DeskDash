import { useSyncExternalStore } from 'react';

/** A short word for the visitor at the bottom of the page (simulation/parts.tsx), gone after a few seconds. */
const SHOWN_MS = 5000;

let current: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function showNotice(text: string): void {
  current = text;
  clearTimeout(timer);
  timer = setTimeout(() => setNotice(undefined), SHOWN_MS);
  listeners.forEach(listener => listener());
}

function setNotice(text: string | undefined): void {
  current = text;
  listeners.forEach(listener => listener());
}

export function hideNotice(): void {
  clearTimeout(timer);
  setNotice(undefined);
}

export function useNotice(): string | undefined {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => current,
  );
}
