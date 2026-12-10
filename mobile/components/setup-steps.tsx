import { Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/hooks/use-theme-preference';
import { INSTALL_COMMAND, REPO_URL } from '@/lib/links';

/**
 * How to get DeskDash on the PC: the PowerShell command, and a way to send it there, since typing it off a phone
 * is no fun. In the introduction and on the start screen's "Set up your PC".
 */
export function InstallSteps() {
  const theme = useTheme();
  return (
    <View style={styles.block}>
      <Text style={[styles.body, { color: theme.text }]}>On your Windows 10 or 11 PC, open PowerShell and run:</Text>
      <View style={[styles.code, { backgroundColor: theme.card, borderColor: theme.line }]}>
        <Text selectable style={[styles.codeText, { color: theme.text }]}>
          {INSTALL_COMMAND}
        </Text>
      </View>
      <Text style={[styles.hint, { color: theme.muted }]}>
        Nothing else to install. DeskDash then runs in the tray, by the clock, and starts with Windows.
      </Text>
      <View style={styles.buttons}>
        <SmallButton
          icon="square.and.arrow.up"
          label="Send to my PC"
          onPress={() => void Share.share({ message: INSTALL_COMMAND }).catch(() => {})}
        />
        <SmallButton icon="arrow.up.right.square" label="Open on GitHub" onPress={() => void Linking.openURL(REPO_URL)} />
      </View>
    </View>
  );
}

/** How to pair, once DeskDash runs on the PC. */
export function PairSteps() {
  const theme = useTheme();
  const steps = [
    'Click the DeskDash icon in the tray to open the admin panel.',
    'Go to Devices and choose Pair a device.',
    'Scan the code with this device.',
  ];
  return (
    <View style={styles.block}>
      {steps.map((step, i) => (
        <View key={step} style={styles.step}>
          <View style={[styles.number, { backgroundColor: theme.track }]}>
            <Text style={[styles.numberText, { color: theme.text }]}>{i + 1}</Text>
          </View>
          <Text style={[styles.body, styles.stepText, { color: theme.text }]}>{step}</Text>
        </View>
      ))}
      <Text style={[styles.hint, { color: theme.muted }]}>
        This device and the PC need the same Wi-Fi, or a USB cable on Android (set up in the admin panel).
      </Text>
    </View>
  );
}

function SmallButton({ icon, label, onPress }: { icon: 'square.and.arrow.up' | 'arrow.up.right.square'; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.smallButton, { borderColor: theme.line, opacity: pressed ? 0.6 : 1 }]}>
      <IconSymbol name={icon} size={18} color={theme.accent} />
      <Text style={[styles.smallButtonText, { color: theme.accent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: 12 },
  body: { fontSize: 16, lineHeight: 23 },
  hint: { fontSize: 14, lineHeight: 20 },
  code: { borderWidth: 1, borderRadius: 10, padding: 12 },
  codeText: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  smallButton: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  smallButtonText: { fontSize: 15, fontWeight: '600' },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepText: { flex: 1 },
  number: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 0 },
  numberText: { fontSize: 14, fontWeight: '700' },
});
