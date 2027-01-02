import { router, useFocusEffect } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as NavigationBar from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { setStatusBarHidden } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, { SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrowserPair } from '@/components/browser-pair';
import { DashboardButton } from '@/components/dashboard-button';
import { HeadWidgets } from '@/components/head-widgets';
import { HiddenBar, useHiddenBar } from '@/components/hidden-bar';
import { PageGrid } from '@/components/page-grid';
import { StartScreen } from '@/components/start-screen';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { BROWSER_CLIENT } from '@/constants/browser-client';
import { SIMULATION } from '@/constants/simulation';
import { useAppStart } from '@/hooks/use-app-start';
import { useConnectionAlert } from '@/hooks/use-connection-alert';
import { useCoveredBottom, useCoveredPart, useDashboardCoveredBottom } from '@/hooks/use-covered-bottom';
import { useScreenSettings } from '@/hooks/use-screen-settings';
import { useServerUrl } from '@/hooks/use-server-url';
import { useTheme } from '@/hooks/use-theme-preference';
import { DashboardLook, useDashboardStyle } from '@/hooks/use-widget-style';
import { DashboardIdContext } from '@/lib/dashboard-context';
import type { DashboardList } from '@/lib/dashboard-switch';
import { useConnection, useNeedsPairing } from '@/lib/desk-provider';
import { dashboardGrid } from '@/lib/grid-layout';
import { loadProblem, refusalProblem } from '@/lib/load-problem';
import { pageBarMode, pageIndicator } from '@/lib/page-indicator';
import { isNotPaired } from '@/lib/protocol/pair';
import type { Dashboard, DashboardPage, HeadWidget } from '@/lib/protocol/types';
import { reminderPlan } from '@/lib/timers/reminder';
import { onDashboard, onScreen, timers } from '@/lib/timers/use-timers';
import { useDashboard } from '@/lib/use-dashboard';
import { widgetRef } from '@/lib/widget-logic';
import { alertFrameShown } from '@/lib/connection-light';
import { CriticalSounds } from '@/widgets/critical-sounds';
import { LimitWatch } from '@/widgets/limit-watch';
import { OnlineWatch } from '@/widgets/online-watch';
import { SessionWatch } from '@/widgets/session-watch';

const PADDING = 12;
/** A horizontal drag this long (px) turns the page. */
const SWIPE = 60;

/** In the dashboard's widget style (DashboardLook), so the screen and its widgets match. */
export default function DashboardScreen() {
  return (
    <DashboardLook>
      <DashboardContent />
    </DashboardLook>
  );
}

function DashboardContent() {
  const theme = useTheme();
  const { state, list, reload } = useDashboard();
  useDashboardStyle(state.status === 'ready' ? state.dashboard.style : undefined);
  const needsPairing = useNeedsPairing();
  const connection = useConnection();
  const { showFrame } = useConnectionAlert();
  // The red frame (Settings → Connection alert): the dot's red, as a frame around the screen.
  const alertFrame = alertFrameShown(connection, showFrame);
  // Refused for another reason than pairing (the app and the PC are too far apart in version): no readings will come.
  const refusal = connection.status === 'refused' && !isNotPaired(connection.error) ? connection.error : null;
  const { loaded, demo, setDemo } = useAppStart();
  const [refreshing, setRefreshing] = useState(false);

  useDashboardOrientation(
    state.status === 'ready' && !needsPairing && !refusal && dashboardGrid(state.dashboard).landscape,
  );
  useDashboardCoveredBottom(state.status === 'ready' && !needsPairing && !refusal ? state.dashboard.coveredBottom : undefined);
  const covered = useCoveredBottom();
  useScreenStaysOn(state.status === 'ready' && !needsPairing);
  useDashboardFullScreen(state.status === 'ready' && !needsPairing && !refusal);

  // In the demo, Back leaves the demo (to the start screen, or the own dashboards) instead of closing the app.
  useFocusEffect(
    useCallback(() => {
      if (!demo || SIMULATION) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setDemo(false);
        return true;
      });
      return () => subscription.remove();
    }, [demo, setDemo]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  // Under the opening until the pairing is read.
  if (!loaded) return <View style={[styles.fill, { backgroundColor: theme.bg }]} />;
  if (needsPairing) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
        {BROWSER_CLIENT ? <BrowserPair /> : <StartScreen />}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      {/* A page fills the screen and does not scroll; the scroll view is there for pull-to-refresh. */}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.muted} />}>
        {refusal ? (
          <>
            <TopBar />
            <Refusal error={refusal} />
          </>
        ) : state.status === 'ready' ? (
          // A new dashboard starts on its first page.
          <DashboardView key={state.dashboard.id} dashboard={state.dashboard} list={list} />
        ) : (
          <>
            <TopBar />
            {state.status === 'loading' && <ActivityIndicator style={styles.message} color={theme.muted} />}
            {state.status === 'noServer' && <Message text="No server address yet. Set it in the settings (the gear above)." />}
            {state.status === 'none' && (
              <Message text="The server has no dashboards. Add a file to its Dashboards folder." />
            )}
            {state.status === 'error' && <Problem error={state.error} unreachable={state.unreachable} onRetry={refresh} />}
          </>
        )}
      </ScrollView>
      {alertFrame && (
        <View pointerEvents="none" style={[styles.layer, styles.alertFrame, { borderColor: theme.critical, bottom: covered.height }]} />
      )}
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

/**
 * The screen does not turn off while a dashboard is on it (a device on the desk is there to be looked at), unless
 * that is turned off in Settings. Only on this screen: the settings and the start screen let it sleep as usual.
 */
function useScreenStaysOn(shown: boolean) {
  const { keepScreenOn } = useScreenSettings();
  const on = shown && keepScreenOn;
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      if (Platform.OS === 'web') {
        return keepWebScreenAwake();
      }

      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      return () => void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    }, [on]),
  );
}

const KEEP_AWAKE_TAG = 'deskdash.dashboard';

interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}

/** The browser's Wake Lock API keeps the screen on while a dashboard is shown; returns the release function. */
function keepWebScreenAwake(): () => void {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
  if (!wakeLock) return () => {};
  let sentinel: WakeLockSentinelLike | null = null;
  let stopped = false;
  const acquire = async () => {
    if (stopped || sentinel || document.visibilityState !== 'visible') return;
    try {
      const lock = await wakeLock.request('screen');
      if (stopped) {
        void lock.release().catch(() => {});
        return;
      }

      sentinel = lock;
      lock.addEventListener('release', () => {
        sentinel = null;
      });
    } catch {
      // Not allowed yet (e.g. the page is not visible): the next visibility change tries again.
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') void acquire();
  };
  void acquire();
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisibility);
    const lock = sentinel;
    sentinel = null;
    void lock?.release().catch(() => {});
  };
}

/**
 * While a dashboard is on screen, it fills it: Android's status and navigation bars hide, and a swipe from the edge
 * shows them for a moment. The other screens (settings, pairing) keep them. Off in Settings → Screen → Full screen.
 */
function useDashboardFullScreen(shown: boolean) {
  const { fullScreen } = useScreenSettings();
  const on = shown && fullScreen && Platform.OS === 'android';
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      const hide = () => {
        setStatusBarHidden(true, 'fade');
        NavigationBar.setVisibilityAsync('hidden').catch(() => {});
      };
      hide();
      // Android may show the bars again after the app was in the background.
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') hide();
      });
      return () => {
        subscription.remove();
        setStatusBarHidden(false, 'fade');
        NavigationBar.setVisibilityAsync('visible').catch(() => {});
      };
    }, [on]),
  );
}

function lock(orientation: ScreenOrientation.OrientationLock) {
  // Not every platform can lock (e.g. a desktop browser): the dashboard then fits the window as it is.
  ScreenOrientation.lockAsync(orientation).catch(() => {});
}

/**
 * One dashboard: its pages switched with the bar or by swiping. Only the open page is mounted, so the server
 * sends only the data on screen, and what OnlineWatch and CriticalSounds watch on the others.
 */
function DashboardView({ dashboard, list }: { dashboard: Dashboard; list: DashboardList | null }) {
  const [pageId, setPageId] = useState(dashboard.pages[0]?.id);
  // 1: the new page comes from the right, -1: from the left, 0: no animation (first show, reload).
  const [direction, setDirection] = useState(0);
  // The room left for the grid under the top bar; measured, since the bar takes what it needs. The grid lies over
  // this area (absolute), so its own size never feeds back into the measure: otherwise, after the phone turns
  // sideways, the grid sized for the upright screen would keep the area tall and the page would scroll.
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const pages = dashboard.pages;
  const index = Math.max(0, pages.findIndex(p => p.id === pageId));
  const page = pages[index];
  const grid = dashboardGrid(dashboard);
  // Nothing is drawn on the part of the screen the dashboard says is covered (the edge of a stand).
  const covered = useCoveredPart(dashboard);
  // Without the bar above it the grid fills the screen; the bar comes over it (components/hidden-bar.tsx).
  const barHidden = dashboard.hideTopBar === true;
  const bar = useHiddenBar(barHidden);
  const hideBar = bar.hide;

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= pages.length || to === index) return;
      setDirection(to > index ? 1 : -1);
      setPageId(pages[to].id);
    },
    [index, pages],
  );

  const openWidget = useCallback((id: string) => go(pages.findIndex(p => p.widgets.some(w => w.id === id))), [go, pages]);

  // The timers of widgets removed in the editor go with them; the reminders of every page run from here on.
  useEffect(() => {
    const widgets = dashboard.pages.flatMap(p => p.widgets);
    const reminders = new Map(widgets.filter(w => w.kind === 'reminder').map(w => [w.id, reminderPlan(w)]));
    void timers.prune(dashboard.id, widgets).then(() => timers.remind(dashboard.id, reminders, Date.now));
  }, [dashboard]);

  // A timer that is up on the open page says so itself, without a message over it.
  useFocusEffect(
    useCallback(() => (page ? onScreen.show(page.widgets.map(w => widgetRef(dashboard.id, w.id))) : undefined), [dashboard.id, page]),
  );

  // A tap on a message over the screens opens the page of its widget (components/timer-alerts.tsx).
  useEffect(() => {
    const refs = (p: DashboardPage) => p.widgets.map(w => widgetRef(dashboard.id, w.id));
    return onDashboard.show(pages.flatMap(refs), key => go(pages.findIndex(p => refs(p).includes(key))));
  }, [dashboard.id, pages, go]);

  // Made again when the page changes (between gestures), so it always turns from the current page.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        // A touch anywhere else puts the hidden bar away again, and goes on to the widget under it.
        onStartShouldSetPanResponderCapture: () => {
          hideBar();
          return false;
        },
        // Only a clearly horizontal drag; vertical ones stay with pull-to-refresh, touches with the widgets.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_e, g) => {
          if (g.dx <= -SWIPE) go(index + 1);
          else if (g.dx >= SWIPE) go(index - 1);
        },
      }),
    [go, index, hideBar],
  );

  const measure = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setArea(old => (old && old.width === width && old.height === height ? old : { width, height }));
  }, []);

  if (!page) {
    return (
      <>
        <TopBar head={dashboard.head} list={list} />
        <Message text="This dashboard has no pages." />
      </>
    );
  }

  const topBar = (
    <TopBar head={dashboard.head} list={list} onOpenWidget={openWidget}>
      <PageTitle pages={pages} index={index} onSelect={go} />
    </TopBar>
  );
  const entering = direction === 0 ? undefined : (direction > 0 ? SlideInRight : SlideInLeft).duration(220);

  return (
    // Widgets find their status from the server under this dashboard's id.
    <DashboardIdContext.Provider value={dashboard.id}>
      <CriticalSounds dashboard={dashboard} />
      <OnlineWatch dashboard={dashboard} />
      <LimitWatch dashboard={dashboard} />
      <SessionWatch dashboard={dashboard} />
      <View style={styles.fill} {...swipe.panHandlers}>
        {!barHidden && topBar}
        <View style={styles.fill} onLayout={measure}>
          {area && (
            <Animated.View key={page.id} entering={entering} style={styles.layer}>
              {page.widgets.length === 0 ? (
                <Message text="This page has no widgets yet." />
              ) : (
                <PageGrid page={page} columns={grid.columns} rows={grid.rows} width={area.width} height={area.height} covered={covered} />
              )}
            </Animated.View>
          )}
        </View>
      </View>
      {barHidden && <HiddenBar state={bar}>{topBar}</HiddenBar>}
    </DashboardIdContext.Provider>
  );
}

/**
 * The only line above the grid: the pages at the left, and at the right the mini widgets with the connection dot and, in the
 * corner, the list of dashboards when there are several and the gear to the settings; the last two stay in their place
 * whatever else is shown. No dashboard name and no tab bar, so the widgets get the screen. In the demo the DEMO badge
 * stands in for the gear: the settings are about a real PC, and the badge (or Back) is the way out.
 */
function TopBar({
  children,
  head,
  list = null,
  onOpenWidget,
}: {
  children?: ReactNode;
  head?: HeadWidget[];
  /** The dashboards to choose from. */
  list?: DashboardList | null;
  /** Opens the page with this widget (the running timer in the bar). */
  onOpenWidget?: (id: string) => void;
}) {
  const theme = useTheme();
  const { demo } = useAppStart();

  return (
    <View style={styles.topBar}>
      <View style={styles.titleSlot}>{children}</View>
      <HeadWidgets head={head} onOpenWidget={onOpenWidget} />
      <DashboardButton list={list} />
      {demo ? (
        <DemoBadge />
      ) : (
        <Pressable
          onPress={() => router.push('/settings')}
          hitSlop={{ top: 12, bottom: 12, left: 5, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          style={({ pressed }) => [styles.gear, pressed && styles.pressed]}>
          <IconSymbol name="gearshape.fill" size={22} color={theme.muted} />
        </Pressable>
      )}
    </View>
  );
}

/** "Demo" in the corner while the demo runs; a tap explains it and offers the way out. */
function DemoBadge() {
  const theme = useTheme();
  const { setDemo } = useAppStart();

  function explain() {
    // The web simulation has no way out of the demo, and nothing to pair with.
    if (SIMULATION) return;
    Alert.alert('Demo', 'The readings here are made up. Pair the app with DeskDash on your PC to see its own.', [
      { text: 'Leave demo', style: 'destructive', onPress: () => setDemo(false) },
      { text: 'Keep looking', style: 'cancel' },
      { text: 'Pair', onPress: () => router.push('/pair') },
    ]);
  }

  return (
    <Pressable
      onPress={explain}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Demo mode"
      style={({ pressed }) => [styles.demo, { borderColor: theme.accent }, pressed && styles.pressed]}>
      <Text style={[styles.demoText, { color: theme.accent }]}>DEMO</Text>
    </Pressable>
  );
}

/**
 * The pages above the grid: the names of all of them, the open one standing out (a tap opens one), while they fit
 * beside the mini widgets; when they don't, the open page's name and its place among the pages: a dot per page (a tap
 * opens it) up to MAX_PAGE_DOTS pages, above that a counter between two arrows, as a mouse can't swipe (pageBarMode,
 * pageIndicator). One page: its name only.
 * The names stay laid out, hidden, while they don't fit, so a rename or a turn of the phone is measured again.
 */
function PageTitle({ pages, index, onSelect }: { pages: DashboardPage[]; index: number; onSelect: (i: number) => void }) {
  const theme = useTheme();
  const [namesWidth, setNamesWidth] = useState<number>();
  const [available, setAvailable] = useState<number>();
  const mode = pageBarMode(pages.length, namesWidth, available);
  const indicator = pageIndicator(pages.length, index);
  const name = (
    <Text style={[styles.pageName, { color: theme.muted }]} numberOfLines={1}>
      {pages[index]?.name.toUpperCase()}
    </Text>
  );

  if (mode === 'single') return <View style={styles.title}>{name}</View>;

  const shown = mode === 'names';
  return (
    <View
      style={styles.title}
      onLayout={e => {
        const width = e.nativeEvent.layout.width;
        setAvailable(old => (old === width ? old : width));
      }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={shown ? styles.bar : styles.measure}
        accessibilityRole="tablist"
        importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!shown}
        contentContainerStyle={styles.barContent}
        onContentSizeChange={width => setNamesWidth(old => (old === width ? old : width))}>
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
      {!shown && name}
      {!shown && indicator.kind === 'dots' && (
        <View style={styles.dots} accessibilityRole="tablist">
          {pages.map((p, i) => (
            <Pressable
              key={p.id}
              onPress={() => onSelect(i)}
              hitSlop={{ top: 10, bottom: 10, left: 3, right: 3 }}
              accessibilityRole="tab"
              accessibilityLabel={p.name}
              accessibilityState={{ selected: i === index }}
              style={[styles.pageDot, { backgroundColor: i === index ? theme.text : theme.line }]}
            />
          ))}
        </View>
      )}
      {!shown && indicator.kind === 'counter' && (
        <View style={styles.counterRow}>
          <PageArrow by={-1} page={pages[index - 1]} onPress={() => onSelect(index - 1)} />
          <Text
            style={[styles.counter, { color: theme.muted }]}
            accessibilityLabel={`Page ${index + 1} of ${pages.length}`}
          >
            {indicator.text}
          </Text>
          <PageArrow by={1} page={pages[index + 1]} onPress={() => onSelect(index + 1)} />
        </View>
      )}
    </View>
  );
}

/** To the page before or after the open one, beside the counter; pale when there is none. */
function PageArrow({ by, page, onPress }: { by: 1 | -1; page: DashboardPage | undefined; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!page}
      hitSlop={{ top: 8, bottom: 8, left: by === 1 ? 2 : 6, right: by === 1 ? 6 : 2 }}
      accessibilityRole="button"
      accessibilityLabel={page ? `Open page ${page.name}` : by === 1 ? 'Next page' : 'Previous page'}
      style={({ pressed }) => [styles.pageArrow, !page && styles.noPage, pressed && styles.pressed]}>
      <IconSymbol name={by === 1 ? 'chevron.right' : 'chevron.left'} size={22} color={theme.text} />
    </Pressable>
  );
}

/**
 * The dashboard could not be loaded: which PC did not answer and what to check, or the server's own error; Try
 * again, and Change address for a PC with a new IP or a switch between the cable and Wi-Fi.
 */
function Problem({ error, unreachable, onRetry }: { error: string; unreachable: boolean; onRetry: () => void }) {
  const theme = useTheme();
  const { serverUrl } = useServerUrl();
  const problem = loadProblem(error, unreachable, serverUrl);

  return (
    <View style={styles.problem}>
      <Text style={[styles.problemTitle, { color: theme.text }]}>{problem.title}</Text>
      <Text style={[styles.problemText, { color: theme.muted }]}>{problem.detail}</Text>
      <View style={styles.problemButtons}>
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          style={({ pressed }) => [styles.problemButton, { backgroundColor: theme.accent }, pressed && styles.pressed]}>
          <Text style={[styles.problemButtonText, { color: theme.bg }]}>Try again</Text>
        </Pressable>
        {unreachable && (
          <Pressable
            onPress={() => router.push({ pathname: '/settings', params: { change: 'address' } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.problemButton, styles.outline, { borderColor: theme.accent }, pressed && styles.pressed]}>
            <Text style={[styles.problemButtonText, { color: theme.accent }]}>Change address</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Why nothing works: the server's own words about which of the two to update. */
function Refusal({ error }: { error: string }) {
  const theme = useTheme();
  const problem = refusalProblem(error);

  return (
    <View style={styles.problem}>
      <Text style={[styles.problemTitle, { color: theme.text }]}>{problem.title}</Text>
      <Text style={[styles.problemText, { color: theme.muted }]}>{problem.detail}</Text>
    </View>
  );
}

function Message({ text }: { text: string }) {
  const theme = useTheme();
  return <Text style={[styles.message, { color: theme.muted }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // The red frame while the PC is not reached (Settings → Connection alert): over everything, taking no taps.
  alertFrame: { borderWidth: 8, zIndex: 10 },
  content: { padding: PADDING, flexGrow: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10, minHeight: 34 },
  gear: { padding: 2 },
  pressed: { opacity: 0.5 },
  titleSlot: { flex: 1, minWidth: 0 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { flex: 1 },
  barContent: { gap: 8 },
  // The names laid out but not shown, only to be measured (PageTitle).
  measure: { position: 'absolute', left: 0, right: 0, opacity: 0, pointerEvents: 'none' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipText: { fontSize: 14, fontWeight: '600' },
  pageName: { flexShrink: 1, fontSize: 12, fontWeight: '600', letterSpacing: 1.2 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pageDot: { width: 7, height: 7, borderRadius: 3.5 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  counter: { fontSize: 12, fontVariant: ['tabular-nums'] },
  pageArrow: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  noPage: { opacity: 0.3 },
  message: { marginTop: 24, fontSize: 15, lineHeight: 21 },
  problem: { marginTop: 24, gap: 10 },
  problemTitle: { fontSize: 18, fontWeight: '700' },
  problemText: { fontSize: 15, lineHeight: 21 },
  problemButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  problemButton: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 },
  outline: { borderWidth: 1 },
  problemButtonText: { fontSize: 15, fontWeight: '600' },
  demo: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  demoText: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
});
