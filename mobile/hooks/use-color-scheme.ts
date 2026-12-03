import { useColorScheme as useRNColorScheme } from 'react-native';

/**
 * React Native may return 'unspecified'; the app only knows 'light' and 'dark'.
 */
export function useColorScheme(): 'light' | 'dark' {
  return useRNColorScheme() === 'dark' ? 'dark' : 'light';
}
