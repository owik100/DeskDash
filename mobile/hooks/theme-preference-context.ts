import { createContext } from 'react';

/** The user's choice in Settings: follow the phone, or always light / dark. */
export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemePreferenceContextValue {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

// Own file, so use-color-scheme and use-theme-preference do not import each other.
export const ThemePreferenceContext = createContext<ThemePreferenceContextValue>({
  preference: 'system',
  setPreference: () => {},
});
