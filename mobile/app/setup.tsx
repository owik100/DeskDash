import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InstallSteps, PairSteps } from '@/components/setup-steps';
import { useTheme } from '@/hooks/use-theme-preference';

/** "Set up your PC" from the start screen: install DeskDash on Windows, then pair. */
export default function SetupScreen() {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: theme.text }]}>1. Install</Text>
        <InstallSteps />
        <Text style={[styles.heading, styles.second, { color: theme.text }]}>2. Pair</Text>
        <PairSteps />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: 20, gap: 12 },
  heading: { fontSize: 20, fontWeight: '700' },
  second: { marginTop: 20 },
});
