import Constants from 'expo-constants';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { AUTHOR, AUTHOR_URL } from '@/lib/links';
import { PROTOCOL_VERSION } from '@/lib/protocol/client';

/**
 * The app's version (app.json; the server has its own) and its author, linked to GitHub. protocol: also the protocol
 * version the app speaks, "DeskDash 0.1.0 (protocol 1)", for the settings (where a bug report looks).
 */
export function AppFooter({ protocol = false }: { protocol?: boolean }) {
  const theme = useTheme();
  const version = Constants.expoConfig?.version;
  const label = 'DeskDash' + (version ? ` ${version}` : '') + (protocol ? ` (protocol ${PROTOCOL_VERSION})` : '');
  return (
    <View style={styles.footer}>
      <Text style={[styles.text, { color: theme.muted }]}>{label} · Made by </Text>
      <Pressable onPress={() => void Linking.openURL(AUTHOR_URL)} hitSlop={10} accessibilityRole="link" accessibilityLabel={`${AUTHOR} on GitHub`}>
        {({ pressed }) => (
          <Text style={[styles.text, styles.link, { color: theme.accent, opacity: pressed ? 0.6 : 1 }]}>{AUTHOR}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 8 },
  text: { fontSize: 13 },
  link: { fontWeight: '600' },
});
