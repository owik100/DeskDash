import { memo, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/use-theme-preference';
import { useConnection } from '@/lib/desk-provider';
import { layoutGrid } from '@/lib/grid-layout';
import type { DashboardPage } from '@/lib/protocol/types';
import { useDashboard } from '@/lib/use-dashboard';
import { widgetComponent } from '@/widgets/registry';

const PADDING = 16;
const GAP = 12;
/** Height of one grid row on the phone-portrait profile. */
const ROW_HEIGHT = 176;

export default function DashboardScreen() {
  const theme = useTheme();
  const { state, reload } = useDashboard();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  // For now the first page; switching pages comes with the other widgets.
  const page = state.status === 'ready' ? state.dashboard.pages[0] : undefined;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.muted} />}>
        <Header title={state.status === 'ready' ? state.dashboard.name : 'DeskDash'} subtitle={page?.name} />
        {state.status === 'loading' && <ActivityIndicator style={styles.message} color={theme.muted} />}
        {state.status === 'noServer' && <Message text="No server address yet. Set it in the Settings tab." />}
        {state.status === 'none' && <Message text="The server has no dashboards. Add a file to its Dashboards folder." />}
        {state.status === 'error' && <Message text={`Could not load the dashboard: ${state.error}. Pull down to try again.`} />}
        {page && state.status === 'ready' && <PageGrid page={page} columns={state.dashboard.columns} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = useTheme();
  const connection = useConnection();
  const dot =
    connection.status === 'connected' ? '#22c55e' : connection.status === 'connecting' ? '#f59e0b' : '#ef4444';

  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.dot, { backgroundColor: dot }]} />
      </View>
      {subtitle && <Text style={[styles.subtitle, { color: theme.muted }]}>{subtitle.toUpperCase()}</Text>}
    </View>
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
  content: { padding: PADDING, paddingBottom: 32 },
  header: { marginTop: 8, marginBottom: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  subtitle: { fontSize: 12, fontWeight: '600', letterSpacing: 1.2, marginTop: 4 },
  message: { marginTop: 24, fontSize: 15, lineHeight: 21 },
});
