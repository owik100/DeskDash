import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StartScreen } from '@/components/start-screen';
import { useTheme } from '@/hooks/use-theme-preference';

/** The start screen from the settings ("Open start screen"), when the dashboard would be shown instead of it. */
export default function StartRoute() {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['bottom', 'left', 'right']}>
      <StartScreen />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
