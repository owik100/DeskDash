import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { MARK_BG } from '@/constants/brand-mark';
import { InstallSteps, PairSteps } from '@/components/setup-steps';
import { useAppStart } from '@/hooks/use-app-start';
import { useTheme } from '@/hooks/use-theme-preference';

const PAGES = 3;

/**
 * The introduction, on the first start only: what DeskDash does, how to install it on the PC, how to pair. Skip
 * leaves at any page; either way it is not shown again.
 */
export default function WelcomeScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { finishOnboarding, setDemo } = useAppStart();
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);

  function leave(demo = false) {
    finishOnboarding();
    if (demo) setDemo(true);
    router.replace('/');
  }

  function goTo(next: number) {
    scroller.current?.scrollTo({ x: next * width, animated: true });
    setPage(next);
  }

  function scrolled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setPage(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  const last = page === PAGES - 1;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topBar}>
        {!last && (
          <Pressable onPress={() => leave()} hitSlop={12} accessibilityRole="button">
            <Text style={[styles.skip, { color: theme.muted }]}>Skip</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={scrolled}
        style={styles.fill}>
        <Page width={width} title="Your PC, at a glance">
          <Text style={[styles.body, { color: theme.text }]}>
            Live readings from your Windows PC on your phone or tablet: CPU, GPU, memory and temperatures. Change the volume or the
            sound output with a tap. Build your own dashboards in the admin panel on the PC.
          </Text>
          <SampleTiles />
        </Page>
        <Page width={width} title="Install DeskDash on your PC">
          <InstallSteps />
        </Page>
        <Page width={width} title="Pair once">
          <PairSteps />
          <Text style={[styles.body, { color: theme.muted }]}>After that, this device finds the PC by itself.</Text>
        </Page>
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${PAGES}`}>
          {Array.from({ length: PAGES }, (_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: i === page ? theme.accent : theme.line }, i === page && styles.dotOn]} />
          ))}
        </View>
        {last ? (
          <View style={styles.finalButtons}>
            <BigButton title="Pair now" onPress={() => leave()} />
            <Pressable onPress={() => leave(true)} hitSlop={8} accessibilityRole="button" style={styles.textButton}>
              <Text style={[styles.textButtonText, { color: theme.accent }]}>Try the demo first</Text>
            </Pressable>
          </View>
        ) : (
          <BigButton title="Next" onPress={() => goTo(page + 1)} />
        )}
      </View>
    </SafeAreaView>
  );
}

function Page({ width, title, children }: { width: number; title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <ScrollView style={{ width }} contentContainerStyle={styles.page}>
      <View style={styles.tile}>
        <BrandMark size={44} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      {children}
    </ScrollView>
  );
}

/** A taste of a dashboard: four cards, one of them at its warning level. */
function SampleTiles() {
  const theme = useTheme();
  const tiles = [
    { title: 'CPU', value: '23', unit: '%', color: theme.accent },
    { title: 'GPU', value: '41', unit: '%', color: theme.accent },
    { title: 'CPU Temp', value: '82', unit: '°C', color: theme.warning },
    { title: 'Volume', value: '40', unit: '%', color: theme.text },
  ];
  return (
    <View style={styles.tiles} accessible accessibilityLabel="Example dashboard cards">
      {tiles.map(tile => (
        <View key={tile.title} style={[styles.sample, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <Text style={[styles.sampleTitle, { color: theme.muted }]}>{tile.title}</Text>
          <Text style={[styles.sampleValue, { color: tile.color }]}>
            {tile.value}
            <Text style={[styles.sampleUnit, { color: theme.muted }]}> {tile.unit}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

function BigButton({ title, onPress }: { title: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: theme.accent, opacity: pressed ? 0.75 : 1 }]}>
      <Text style={[styles.buttonText, { color: theme.bg }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: { height: 44, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  skip: { fontSize: 16, fontWeight: '600' },
  page: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16, gap: 18 },
  tile: { width: 64, height: 64, borderRadius: 16, backgroundColor: MARK_BG, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  sample: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  sampleTitle: { fontSize: 13, fontWeight: '600' },
  sampleValue: { fontSize: 30, fontWeight: '700' },
  sampleUnit: { fontSize: 16, fontWeight: '600' },
  bottom: { paddingHorizontal: 24, paddingBottom: 16, gap: 18 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { width: 22 },
  finalButtons: { gap: 6 },
  button: { borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  buttonText: { fontSize: 17, fontWeight: '700' },
  textButton: { alignItems: 'center', paddingVertical: 10 },
  textButtonText: { fontSize: 16, fontWeight: '600' },
});
