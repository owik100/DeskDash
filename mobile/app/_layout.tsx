import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { Themes } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ServerUrlProvider } from '@/hooks/use-server-url';
import { ThemePreferenceProvider } from '@/hooks/use-theme-preference';
import { DashboardChoiceProvider } from '@/hooks/use-dashboard-choice';
import { PairingProvider } from '@/hooks/use-pairing';
import { CatalogProvider } from '@/lib/catalog';
import { DeskProvider } from '@/lib/desk-provider';

// Navigation (the settings header, screen background) in the colors of our themes.
const navigationThemes: Record<'light' | 'dark', Theme> = {
  light: {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: Themes.light.bg, card: Themes.light.card, border: Themes.light.line },
  },
  dark: {
    ...DarkTheme,
    colors: { ...DarkTheme.colors, background: Themes.dark.bg, card: Themes.dark.bg, border: Themes.dark.line },
  },
};

export default function RootLayout() {
  return (
    <ThemePreferenceProvider>
      <ServerUrlProvider>
        <PairingProvider>
          <DashboardChoiceProvider>
            <DeskProvider>
              <CatalogProvider>
                <Shell />
              </CatalogProvider>
            </DeskProvider>
          </DashboardChoiceProvider>
        </PairingProvider>
      </ServerUrlProvider>
    </ThemePreferenceProvider>
  );
}

/** Inside the providers, so the theme chosen in Settings applies. */
function Shell() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={navigationThemes[colorScheme]}>
      <Stack>
        {/* The dashboard fills the screen; settings open from the gear in its corner. */}
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="pair" options={{ title: 'Pair with the computer' }} />
        {/* The editor's full preview in the browser (app/embed.tsx). */}
        <Stack.Screen name="embed" options={{ headerShown: false }} />
      </Stack>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
