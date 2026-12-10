import Constants from 'expo-constants';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';
import { AUTHOR, AUTHOR_URL } from '@/lib/links';

/** The app's version (app.json, the same as the server's) and its author, linked to GitHub. */
export function AppFooter() {
  const theme = useTheme();
  const version = Constants.expoConfig?.version;
  return (
    <View style={styles.footer}>
      <Text style={[styles.text, { color: theme.muted }]}>DeskDash{version ? ` ${version}` : ''} · Made by </Text>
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
