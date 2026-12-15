import { useSyncExternalStore } from 'react';

import { NeonNeutrals, NeonPalette, Themes, type PaletteName, type Scheme } from '@theme';

/**
 * The panel's colors as CSS variables, from mobile/constants/theme.ts: the first look's neutrals and data colors (Neon),
 * which the panel keeps whatever the app's own are; status colors as in the app. The variables: --bg, --card, --line, --text, --muted,
 * --track, --accent, --warning, --critical, --ok, and one per palette color (--iris, --jade, ...). The preference
 * (system, light or dark) is kept in this browser.
 */

export type ThemePreference = 'system' | Scheme;

const STORAGE_KEY = 'deskdash.theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

let preference: ThemePreference = readPreference();

function readPreference(): ThemePreference {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

function scheme(): Scheme {
  if (preference !== 'system') return preference;
  return systemDark.matches ? 'dark' : 'light';
}

function apply(): void {
  const current = scheme();
  const tokens = { ...Themes[current], ...NeonNeutrals[current] };
  const style = document.documentElement.style;
  for (const name of ['bg', 'card', 'line', 'text', 'muted', 'track', 'accent', 'warning', 'critical', 'ok'] as const) {
    style.setProperty(`--${name}`, tokens[name]);
  }
  // The Basic style's accent, the text ink: the Auto color of a widget whose data has no area (editor/model.ts autoAccent).
  style.setProperty('--ink', Themes[current].accent);
  for (const name of Object.keys(NeonPalette) as PaletteName[]) {
    style.setProperty(`--${name}`, NeonPalette[name][current]);
  }
  document.documentElement.dataset.scheme = current;
  style.colorScheme = current;
}

/** Applies the colors now and again when the system switches between light and dark. */
export function startTheme(): void {
  apply();
  systemDark.addEventListener('change', () => {
    apply();
    listeners.forEach(listener => listener());
  });
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  if (next === 'system') localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, next);
  apply();
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The scheme in use now: the preference, or the system's. */
export function useScheme(): Scheme {
  return useSyncExternalStore(subscribe, scheme);
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, () => preference);
}
