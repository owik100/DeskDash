import { useFocusEffect } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/use-theme-preference';
import { useConnection } from '@/lib/desk-provider';
import { dashboardGrid, layoutGrid } from '@/lib/grid-layout';
import type { Dashboard, DashboardPage } from '@/lib/protocol/types';
import { useDashboard } from '@/lib/use-dashboard';
import { widgetComponent } from '@/widgets/registry';

const PADDING = 12;
const GAP = 8;
/** A horizontal drag this long (px) turns the page. */
const SWIPE = 60;

export default function DashboardScreen() {
  const theme = useTheme();
  const { state, reload } = useDashboard();
  const [refreshing, setRefreshing] = useState(false);

  useDashboardOrientation(state.status === 'ready' && dashboardGrid(state.dashboard).landscape);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      {/* A page fills the screen and does not scroll; the scroll view is there for pull-to-refresh. */}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.muted} />}>
        {state.status === 'ready' ? (
          // A new dashboard starts on its first page.
          <DashboardView key={state.dashboard.id} dashboard={state.dashboard} />
        ) : (
          <>
            <Header title="DeskDash" />
            {state.status === 'loading' && <ActivityIndicator style={styles.message} color={theme.muted} />}
            {state.status === 'noServer' && <Message text="No server address yet. Set it in the Settings tab." />}
            {state.status === 'none' && (
              <Message text="The server has no dashboards. Add a file to its Dashboards folder." />
            )}
            {state.status === 'error' && (
              <Message text={`Could not load the dashboard: ${state.error}. Pull down to try again.`} />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * While this tab is open, the phone shows the dashboard in the orientation it was made for; the rest of the app
 * stays upright.
 */
function useDashboardOrientation(landscape: boolean) {
  useFocusEffect(
    useCallback(() => {
      lock(landscape ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP);
      return () => lock(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }, [landscape]),
  );
}

function lock(orientation: ScreenOrientation.OrientationLock) {
  // Not every platform can lock (e.g. a desktop browser): the dashboard then fits the window as it is.
  ScreenOrientation.lockAsync(orientation).catch(() => {});
}

/**
 * One dashboard: its pages switched with the bar or by swiping. Only the open page is mounted, so the server
 * sends only the data on screen.
 */
function DashboardView({ dashboard }: { dashboard: Dashboard }) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [pageId, setPageId] = useState(dashboard.pages[0]?.id);
  // 1: the new page comes from the right, -1: from the left, 0: no animation (first show, reload).
  const [direction, setDirection] = useState(0);
  // The room left for the grid under the header; measured, since the header and the tab bar take what they need.
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const pages = dashboard.pages;
  const index = Math.max(0, pages.findIndex(p => p.id === pageId));
  const page = pages[index];
  const grid = dashboardGrid(dashboard);
  // Sideways the screen is low: the title and the page names share one line.
  const sideways = windowWidth > windowHeight;

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= pages.length || to === index) return;
      setDirection(to > index ? 1 : -1);
      setPageId(pages[to].id);
    },
    [index, pages],
  );

  // Made again when the page changes (between gestures), so it always turns from the current page.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        // Only a clearly horizontal drag; vertical ones stay with pull-to-refresh, touches with the widgets.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_e, g) => {
          if (g.dx <= -SWIPE) go(index + 1);
          else if (g.dx >= SWIPE) go(index - 1);
        },
      }),
    [go, index],
  );

  const measure = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setArea(old => (old && old.width === width && old.height === height ? old : { width, height }));
  }, []);

  if (!page) {
    return (
      <>
        <Header title={dashboard.name} />
        <Message text="This dashboard has no pages." />
      </>
    );
  }

  const entering = direction === 0 ? undefined : (direction > 0 ? SlideInRight : SlideInLeft).duration(220);
  const pageNav =
    pages.length > 1 ? (
      <PageBar pages={pages} index={index} onSelect={go} sideways={sideways} />
    ) : (
      <PageName name={page.name} sideways={sideways} />
    );

  return (
    <View style={styles.fill} {...swipe.panHandlers}>
      {sideways ? (
        <View style={styles.topLine}>
          <Header title={dashboard.name} compact />
          {pageNav}
        </View>
      ) : (
        <>
          <Header title={dashboard.name} />
          {pageNav}
        </>
      )}
      <View style={styles.fill} onLayout={measure}>
        {area && (
          <Animated.View key={page.id} entering={entering}>
            <PageGrid page={page} columns={grid.columns} rows={grid.rows} width={area.width} height={area.height} />
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function Header({ title, compact }: { title: string; compact?: boolean }) {
  const theme = useTheme();
  const connection = useConnection();
  const dot =
    connection.status === 'connected'
      ? theme.scheme === 'dark'
        ? '#07a366'
        : '#00814f'
      : connection.status === 'connecting'
        ? theme.warning
        : theme.critical;

  return (
    <View style={[styles.header, compact && styles.compactHeader]}>
      <Text style={[styles.title, compact && styles.compactTitle, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.dot, { backgroundColor: dot }]} accessibilityLabel={`Connection: ${connection.status}`} />
    </View>
  );
}

function PageName({ name, sideways }: { name: string; sideways: boolean }) {
  const theme = useTheme();
  return (
    <Text style={[styles.pageName, sideways && styles.pageNameBeside, { color: theme.muted }]}>
      {name.toUpperCase()}
    </Text>
  );
}

/** Names of the pages; the open one stands out. Scrolls sideways when they do not fit. */
function PageBar({
  pages,
  index,
  onSelect,
  sideways,
}: {
  pages: DashboardPage[];
  index: number;
  onSelect: (i: number) => void;
  /** Next to the title instead of under it. */
  sideways: boolean;
}) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={sideways ? styles.barBeside : styles.bar}
      contentContainerStyle={[styles.barContent, sideways && styles.barContentBeside]}>
      {pages.map((p, i) => {
        const active = i === index;
        return (
          <Pressable
            key={p.id}
            onPress={() => onSelect(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.chip,
              { borderColor: theme.line },
              active && { backgroundColor: theme.card, borderColor: theme.accent },
            ]}>
            <Text style={[styles.chipText, { color: active ? theme.text : theme.muted }]}>{p.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Message({ text }: { text: string }) {
  const theme = useTheme();
  return <Text style={[styles.message, { color: theme.muted }]}>{text}</Text>;
}

/** One page: the screen area divided into columns × rows, every widget sized to the cells it covers. */
const PageGrid = memo(function PageGrid({
  page,
  columns,
  rows,
  width,
  height,
}: {
  page: DashboardPage;
  columns: number;
  rows: number;
  width: number;
  height: number;
}) {
  const layout = useMemo(() => layoutGrid(page.widgets, columns, rows), [page.widgets, columns, rows]);

  if (page.widgets.length === 0) return <Message text="This page has no widgets yet." />;

  const cellWidth = (width - (columns - 1) * GAP) / columns;
  const cellHeight = (height - (rows - 1) * GAP) / rows;

  return (
    <View style={{ width, height }}>
      {layout.placed.map(({ widget, row, column, rowSpan, columnSpan }) => {
        const Widget = widgetComponent(widget.kind);
        return (
          <View
            key={widget.id}
            style={{
              position: 'absolute',
              left: Math.round(column * (cellWidth + GAP)),
              top: Math.round(row * (cellHeight + GAP)),
            }}>
            <Widget
              widget={widget}
              width={Math.floor(columnSpan * cellWidth + (columnSpan - 1) * GAP)}
              height={Math.floor(rowSpan * cellHeight + (rowSpan - 1) * GAP)}
            />
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: PADDING, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  compactHeader: { marginTop: 0, flexShrink: 1, maxWidth: '40%' },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, flexShrink: 1 },
  compactTitle: { fontSize: 20 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 10 },
  pageName: { fontSize: 12, fontWeight: '600', letterSpacing: 1.2, marginTop: 4, marginBottom: 12 },
  pageNameBeside: { marginTop: 0, marginBottom: 0 },
  bar: { marginTop: 10, marginBottom: 12, marginHorizontal: -PADDING, flexGrow: 0 },
  barBeside: { flex: 1 },
  barContent: { paddingHorizontal: PADDING, gap: 8 },
  barContentBeside: { paddingHorizontal: 0 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipText: { fontSize: 14, fontWeight: '600' },
  message: { marginTop: 24, fontSize: 15, lineHeight: 21 },
});
