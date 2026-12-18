import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppFooter } from '@/components/app-footer';
import { BrandMark } from '@/components/brand-mark';
import { MARK_BG } from '@/constants/brand-mark';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAppStart } from '@/hooks/use-app-start';
import { usePairing } from '@/hooks/use-pairing';
import { useTheme } from '@/hooks/use-theme-preference';
import { useConnection } from '@/lib/desk-provider';

type IconName = ComponentProps<typeof IconSymbol>['name'];

/**
 * What an unpaired device (a phone, a tablet) shows instead of a dashboard: pairing first (scan the code), then the
 * other ways in: the code by hand, installing DeskDash on the PC, the demo, the settings. Also opened from the
 * settings (app/start.tsx), when the device is paired or in the demo.
 */
export function StartScreen() {
  const theme = useTheme();
  const { demo, setDemo } = useAppStart();
  const { pairing } = usePairing();
  const connection = useConnection();
  const removed = connection.status === 'refused';
  const again = connection.status === 'pairAgain' ? connection.reason : null;
  // A device the computer removed, or whose pairing no longer works, has no dashboards to go back to.
  const paired = pairing !== null && !removed && !again;

  // Into or out of the demo, then to the dashboard (from app/start.tsx: back down to it).
  function demoTo(on: boolean) {
    setDemo(on);
    if (router.canGoBack()) router.dismissTo('/');
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.main}>
        <View style={styles.tile}>
          <BrandMark size={72} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>{removed || again ? 'Pair again' : 'Connect to your PC'}</Text>
        <Text style={[styles.lead, { color: theme.muted }]}>
          {again === 'encryption'
            ? 'DeskDash now encrypts the connection between this device and your computer. Pair this device once more: scan the code in the admin panel under Devices.'
            : again === 'certificate'
              ? 'The computer has a new certificate (made in its settings), so every device has to pair again. Scan the new code in the admin panel under Devices.'
              : removed
                ? 'The computer does not know this device any more: it was removed in the admin panel, or this is another computer.'
                : paired && pairing
                  ? `Paired as ${pairing.name || 'this device'}. Pair with another PC, or set one up.`
                  : 'Pair this device with DeskDash on your computer to see its dashboards.'}
        </Text>

        <Pressable
          onPress={() => router.push('/pair')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, { backgroundColor: theme.accent, opacity: pressed ? 0.75 : 1 }]}>
          <IconSymbol name="qrcode.viewfinder" size={22} color={theme.bg} />
          <Text style={[styles.primaryText, { color: theme.bg }]}>Scan pairing code</Text>
        </Pressable>

        {/* Paired (opened from the settings): straight back to the own dashboards, leaving the demo if it runs. */}
        {paired && (
          <Pressable
            onPress={() => demoTo(false)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondary, { borderColor: theme.accent, opacity: pressed ? 0.6 : 1 }]}>
            <IconSymbol name="square.grid.2x2" size={22} color={theme.accent} />
            <Text style={[styles.primaryText, { color: theme.accent }]}>Back to my dashboards</Text>
          </Pressable>
        )}

        <View style={[styles.options, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <Option icon="keyboard" title="Enter the code by hand" onPress={() => router.push({ pathname: '/pair', params: { mode: 'manual' } })} />
          <Option icon="desktopcomputer" title="Set up your PC" note="Install DeskDash on Windows" onPress={() => router.push('/setup')} />
          {demo ? (
            // Paired: Back to my dashboards above does it.
            !paired && <Option icon="play.circle" title="Leave the demo" note="Back to the start screen" onPress={() => demoTo(false)} />
          ) : (
            <Option icon="play.circle" title="Try the demo" note="Made-up readings, no PC needed" onPress={() => demoTo(true)} />
          )}
          <Option icon="gearshape.fill" title="Settings" onPress={() => router.push('/settings')} last />
        </View>
      </View>
      <AppFooter />
    </ScrollView>
  );
}

function Option({ icon, title, note, onPress, last }: { icon: IconName; title: string; note?: string; onPress: () => void; last?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.option,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
        pressed && { backgroundColor: theme.track },
      ]}>
      <IconSymbol name={icon} size={22} color={theme.muted} />
      <View style={styles.optionText}>
        <Text style={[styles.optionTitle, { color: theme.text }]}>{title}</Text>
        {note && <Text style={[styles.optionNote, { color: theme.muted }]}>{note}</Text>}
      </View>
      <IconSymbol name="chevron.right" size={20} color={theme.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: 24, paddingBottom: 8, gap: 16 },
  /** Centered in the room the footer leaves. */
  main: { flex: 1, justifyContent: 'center', gap: 16 },
  tile: { alignSelf: 'center', width: 104, height: 104, borderRadius: 24, backgroundColor: MARK_BG, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 16, lineHeight: 23, textAlign: 'center', marginBottom: 8 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14, paddingVertical: 16 },
  primaryText: { fontSize: 17, fontWeight: '700' },
  secondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14, borderWidth: 1.5, paddingVertical: 14 },
  options: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontSize: 16, fontWeight: '600' },
  optionNote: { fontSize: 13 },
});
