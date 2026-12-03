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
} from 'react-native';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/use-theme-preference';
import { useConnection } from '@/lib/desk-provider';
import { layoutGrid } from '@/lib/grid-layout';
import type { Dashboard, DashboardPage } from '@/lib/protocol/types';
import { useDashboard } from '@/lib/use-dashboard';
import { widgetComponent } from '@/widgets/registry';

const PADDING = 16;
const GAP = 12;
/** Height of one grid row on the phone-portrait profile. */
const ROW_HEIGHT = 176;
/** A horizontal drag this long (px) turns the page. */
const SWIPE = 60;

export default function DashboardScreen() {
  const theme = useTheme();
  const { state, reload } = useDashboard();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top']}>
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
 * One dashboard: its pages switched with the bar or by swiping. Only the open page is mounted, so the server
 * sends only the data on screen.
 */
function DashboardView({ dashboard }: { dashboard: Dashboard }) {
  const [pageId, setPageId] = useState(dashboard.pages[0]?.id);
  // 1: the new page comes from the right, -1: from the left, 0: no animation (first show, reload).
  const [direction, setDirection] = useState(0);
  const pages = dashboard.pages;
  const index = Math.max(0, pages.findIndex(p => p.id === pageId));
  const page = pages[index];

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
        // Only a clearly horizontal drag; vertical ones stay with the scroll view, touches with the widgets.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_e, g) => {
          if (g.dx <= -SWIPE) go(index + 1);
          else if (g.dx >= SWIPE) go(index - 1);
        },
      }),
    [go, index],
  );

  if (!page) {
    return (
      <>
        <Header title={dashboard.name} />
        <Message text="This dashboard has no pages." />
      </>
    );
  }

  const entering = direction === 0 ? undefined : (direction > 0 ? SlideInRight : SlideInLeft).duration(220);

  return (
    <View {...swipe.panHandlers}>
      <Header title={dashboard.name} />
      {pages.length > 1 ? (
        <PageBar pages={pages} index={index} onSelect={go} />
      ) : (
        <PageName name={page.name} />
      )}
      <Animated.View key={page.id} entering={entering}>
        <PageGrid page={page} columns={dashboard.columns} />
      </Animated.View>
    </View>
  );
}

function Header({ title }: { title: string }) {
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
    <View style={styles.header}>
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.dot, { backgroundColor: dot }]} accessibilityLabel={`Connection: ${connection.status}`} />
    </View>
  );
}

function PageName({ name }: { name: string }) {
  const theme = useTheme();
  return <Text style={[styles.pageName, { color: theme.muted }]}>{name.toUpperCase()}</Text>;
}

/** Names of the pages; the open one stands out. Scrolls sideways when they do not fit. */
function PageBar({ pages, index, onSelect }: { pages: DashboardPage[]; index: number; onSelect: (i: number) => void }) {
  const theme = useTheme();

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.barContent}>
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

const PageGrid = memo(function PageGrid({ page, columns }: { page: DashboardPage; columns: number }) {
  const { width: screenWidth } = useWindowDimensions();
  const layout = useMemo(() => layoutGrid(page.widgets, columns), [page.widgets, columns]);

  const cellWidth = (screenWidth - 2 * PADDING - (columns - 1) * GAP) / columns;
  const height = layout.rows * ROW_HEIGHT + Math.max(0, layout.rows - 1) * GAP;

  if (page.widgets.length === 0) return <Message text="This page has no widgets yet." />;

  return (
    <View style={{ height }}>
      {layout.placed.map(({ widget, row, column, rowSpan, columnSpan }) => {
        const Widget = widgetComponent(widget.kind);
        const width = Math.floor(columnSpan * cellWidth + (columnSpan - 1) * GAP);
        const cellHeight = rowSpan * ROW_HEIGHT + (rowSpan - 1) * GAP;
        return (
          <View
            key={widget.id}
            style={{ position: 'absolute', left: column * (cellWidth + GAP), top: row * (ROW_HEIGHT + GAP) }}>
            <Widget widget={widget} width={width} height={cellHeight} />
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: PADDING, paddingBottom: 32, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pageName: { fontSize: 12, fontWeight: '600', letterSpacing: 1.2, marginTop: 4, marginBottom: 20 },
  bar: { marginTop: 12, marginBottom: 16, marginHorizontal: -PADDING },
  barContent: { paddingHorizontal: PADDING, gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipText: { fontSize: 14, fontWeight: '600' },
  message: { marginTop: 24, fontSize: 15, lineHeight: 21 },
});
