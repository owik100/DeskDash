import { useContext, useEffect, useState } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { ThemePreferenceContext } from '@/hooks/theme-preference-context';

/**
 * To support static rendering, this value needs to be re-calculated on the client side for web.
 * Like the native one, the scheme chosen in Settings wins over the system's.
 */
export function useColorScheme(): 'light' | 'dark' {
  const [hasHydrated, setHasHydrated] = useState(false);
  const { preference } = useContext(ThemePreferenceContext);

  useEffect(() => {
    setHasHydrated(true);
  }, []);

  const colorScheme = useRNColorScheme();

  if (preference !== 'system') {
    return preference;
  }

  if (hasHydrated) {
    return colorScheme === 'dark' ? 'dark' : 'light';
  }

  return 'light';
}
