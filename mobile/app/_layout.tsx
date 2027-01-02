import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, usePathname, type Theme } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable } from 'react-native';
import 'react-native-reanimated';

import { Intro } from '@/components/intro';
import { AgentAsks } from '@/components/agent-asks';
import { TimerNotices } from '@/components/timer-notices';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Themes } from '@/constants/theme';
import { AppStartProvider, useAppStart } from '@/hooks/use-app-start';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ConnectionAlertProvider } from '@/hooks/use-connection-alert';
import { CoveredBottomProvider } from '@/hooks/use-covered-bottom';
import { ScreenSettingsProvider } from '@/hooks/use-screen-settings';
import { ServerUrlProvider } from '@/hooks/use-server-url';
import { ThemePreferenceProvider } from '@/hooks/use-theme-preference';
import { DashboardChoiceProvider } from '@/hooks/use-dashboard-choice';
import { PairingProvider } from '@/hooks/use-pairing';
import { CatalogProvider } from '@/lib/catalog';
import { DeskProvider } from '@/lib/desk-provider';

// The splash screen stays until the opening (components/intro.tsx) is on screen in the same color.
if (Platform.OS !== 'web') SplashScreen.preventAutoHideAsync().catch(() => {});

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
      <ScreenSettingsProvider>
        <ConnectionAlertProvider>
          <ServerUrlProvider>
            <PairingProvider>
              <AppStartProvider>
                <DashboardChoiceProvider>
                  <DeskProvider>
                    <CatalogProvider>
                      <CoveredBottomProvider>
                        <Shell />
                      </CoveredBottomProvider>
                    </CatalogProvider>
                  </DeskProvider>
                </DashboardChoiceProvider>
              </AppStartProvider>
            </PairingProvider>
          </ServerUrlProvider>
        </ConnectionAlertProvider>
      </ScreenSettingsProvider>
    </ThemePreferenceProvider>
  );
}

/** Looks like the header's own way back, and leads to the dashboard. */
function ToDashboard() {
  const theme = Themes[useColorScheme()];
  return (
    <Pressable
      onPress={() => router.replace('/')}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Back to the dashboard"
      style={({ pressed }) => ({ paddingVertical: 8, paddingLeft: Platform.OS === 'web' ? 16 : 0, paddingRight: 16, opacity: pressed ? 0.5 : 1 })}>
      <IconSymbol name="arrow.left" size={24} color={theme.text} />
    </Pressable>
  );
}

/** Inside the providers, so the theme chosen in Settings applies. */
function Shell() {
  const colorScheme = useColorScheme();
  const { loaded } = useAppStart();
  const pathname = usePathname();
  // The opening at every start of the app on the phone; not in the browser preview.
  const [intro, setIntro] = useState(Platform.OS !== 'web');
  const introDone = useCallback(() => setIntro(false), []);

  useEffect(() => {
    if (Platform.OS === 'web') SplashScreen.hideAsync().catch(() => {});
  }, []);

  // Only a dashboard (app/index.tsx) may turn the phone sideways; every other screen stays upright.
  useEffect(() => {
    if (pathname !== '/') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, [pathname]);

  return (
    <ThemeProvider value={navigationThemes[colorScheme]}>
      <Stack
        // A screen with nothing under it (the browser's page reloaded there) has no way back of its own.
        screenOptions={({ navigation, route }) =>
          navigation.getState().routes[0]?.key === route.key ? { headerLeft: () => <ToDashboard /> } : {}
        }>
        {/* The dashboard fills the screen; settings open from the gear in its corner. */}
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="pair" options={{ title: 'Pair with the computer' }} />
        <Stack.Screen name="setup" options={{ title: 'Set up your PC' }} />
        {/* The start screen opened from the settings (app/start.tsx). */}
        <Stack.Screen name="start" options={{ title: '' }} />
        {/* The editor's full preview in the browser (app/embed.tsx). */}
        <Stack.Screen name="embed" options={{ headerShown: false }} />
      </Stack>
      {/* Over every screen, so a timer is heard and stopped anywhere; not in the editor's preview. */}
      {pathname !== '/embed' && <AgentAsks />}
      <TimerNotices />
      <StatusBar style={intro || colorScheme === 'dark' ? 'light' : 'dark'} />
      {intro && <Intro ready={loaded} onDone={introDone} />}
    </ThemeProvider>
  );
}
