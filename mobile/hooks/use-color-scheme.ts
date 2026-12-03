import { useContext } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { ThemePreferenceContext } from '@/hooks/theme-preference-context';

/**
 * The scheme the app shows: the one chosen in Settings, or the phone's when "system" is chosen.
 * React Native may return 'unspecified'; the app only knows 'light' and 'dark'.
 */
export function useColorScheme(): 'light' | 'dark' {
  const { preference } = useContext(ThemePreferenceContext);
  const system = useRNColorScheme() === 'dark' ? 'dark' : 'light';
  return preference === 'system' ? system : preference;
}
