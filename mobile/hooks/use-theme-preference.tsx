import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { Themes, type ThemeTokens } from '@/constants/theme';
import {
  ThemePreferenceContext,
  type ThemePreference,
  type ThemePreferenceContextValue,
} from '@/hooks/theme-preference-context';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useDashboardLook } from '@/hooks/use-widget-style';

export type { ThemePreference } from '@/hooks/theme-preference-context';

const STORAGE_KEY = 'deskdash.theme';

/** Keeps the theme chosen in Settings, saved on the phone. */
export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(value => {
        if (value === 'light' || value === 'dark' || value === 'system') setPreferenceState(value);
      })
      .catch(err => console.warn('Could not read the theme:', err));
  }, []);

  const setPreference = useCallback((value: ThemePreference) => {
    setPreferenceState(value);
    AsyncStorage.setItem(STORAGE_KEY, value).catch(err => console.warn('Could not save the theme:', err));
  }, []);

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference]);
  return <ThemePreferenceContext.Provider value={value}>{children}</ThemePreferenceContext.Provider>;
}

export function useThemePreference(): ThemePreferenceContextValue {
  return useContext(ThemePreferenceContext);
}

/**
 * Colors of the theme in use (the preference, or the phone's when it is "system"). On the dashboard screen
 * (DashboardLook) the widget style's own colors take the place of the app's.
 */
export function useTheme(): ThemeTokens {
  const scheme = useColorScheme();
  const look = useDashboardLook();
  return useMemo(() => {
    const colors = look?.colors?.[scheme];
    return colors ? { ...Themes[scheme], ...colors } : Themes[scheme];
  }, [scheme, look]);
}
