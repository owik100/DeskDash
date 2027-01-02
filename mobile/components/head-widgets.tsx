import {
  addBatteryLevelListener,
  addBatteryStateListener,
  BatteryState,
  getBatteryLevelAsync,
  getBatteryStateAsync,
} from 'expo-battery';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { SIMULATION } from '@/constants/simulation';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { batteryBadge, SAMPLE_BATTERY } from '@/lib/battery-badge';
import { clockFormatOf, clockText } from '@/lib/clock-text';
import { useDashboardId } from '@/lib/dashboard-context';
import { connectionLight, connectionLightText, dotShown } from '@/lib/connection-light';
import { useConnection } from '@/lib/desk-provider';
import { DOT_KIND, dotWhenConnected, findHeadKind, headItems } from '@/lib/protocol/head-kinds';
import type { HeadWidget } from '@/lib/protocol/types';
import { headText, headTimer, runningEnd, type TimerEntry } from '@/lib/timers/entries';
import { useTicker, useTimerEntries } from '@/lib/timers/use-timers';

/**
 * The mini widgets at the right of the top bar, before the buttons, in the dashboard's order, with the connection dot. A kind this app doesn't know (a newer
 * panel, an older app) is skipped.
 */
export function HeadWidgets({ head, onOpenWidget }: { head?: HeadWidget[]; onOpenWidget?: (id: string) => void }): ReactNode {
  const items = headItems(head).flatMap((widget, i) => {
    if (widget.kind === DOT_KIND) return [<DotHead key={i} whenConnected={dotWhenConnected(widget)} />];
    const kind = findHeadKind(widget.kind)?.kind;
    if (kind === 'clock') return [<ClockHead key={i} config={widget.config} />];
    if (kind === 'battery') return [<BatteryHead key={i} />];
    if (kind === 'timer') return [<TimerHead key={i} onOpen={onOpenWidget} />];
    return [];
  });
  return <View style={styles.widgets}>{items}</View>;
}

/** The connection to the PC: green, yellow or red (lib/connection-light.ts). */
function DotHead({ whenConnected }: { whenConnected: boolean }) {
  const theme = useTheme();
  const light = connectionLight(useConnection());
  if (!dotShown(light, whenConnected)) return null;
  const color = light === 'connected' ? theme.ok : light === 'connecting' ? theme.warning : theme.critical;
  return <View style={[styles.dot, { backgroundColor: color }]} accessibilityLabel={`Connection: ${connectionLightText(light)}`} />;
}

/** The device's time. */
function ClockHead({ config }: { config: HeadWidget['config'] }) {
  const theme = useTheme();
  const now = useNow('minute');
  const { time, suffix } = clockText(now, clockFormatOf(config));
  return (
    <View style={styles.clock} accessible accessibilityLabel={`Time ${time}${suffix ? ` ${suffix}` : ''}`}>
      <Text style={[styles.text, { color: theme.muted }]}>{time}</Text>
      {suffix && <Text style={[styles.suffix, { color: theme.muted }]}>{suffix}</Text>}
    </View>
  );
}

/**
 * The device's battery level and state. Not expo-battery's usePowerState: on Android its level event comes only when
 * the battery turns low or okay again, so the percent stood still while charging. The state event comes with every
 * battery broadcast from Android (each percent, too), so the level is read again with it, and when the app comes back.
 * In the browser (the web simulation) expo-battery has no events: its listeners throw, which blanked the whole app, so
 * there it is read at the start and when the page comes back only.
 */
function useDeviceBattery(): { batteryLevel: number; batteryState: BatteryState } {
  const [batteryLevel, setBatteryLevel] = useState(-1);
  const [batteryState, setBatteryState] = useState(BatteryState.UNKNOWN);

  useEffect(() => {
    let live = true;
    const readLevel = () => {
      getBatteryLevelAsync().then(level => live && setBatteryLevel(level), () => {});
    };
    readLevel();
    getBatteryStateAsync().then(state => live && setBatteryState(state), () => {});
    const events = Platform.OS !== 'web';
    const level = events ? addBatteryLevelListener(event => setBatteryLevel(event.batteryLevel)) : undefined;
    const state = events
      ? addBatteryStateListener(event => {
          setBatteryState(event.batteryState);
          readLevel();
        })
      : undefined;
    const app = AppState.addEventListener('change', next => {
      if (next !== 'active') return;
      readLevel();
      getBatteryStateAsync().then(value => live && setBatteryState(value), () => {});
    });
    return () => {
      live = false;
      level?.remove();
      state?.remove();
      app.remove();
    };
  }, []);

  return { batteryLevel, batteryState };
}

/** The device's battery: the percent and an icon, with a bolt while it charges. */
function BatteryHead() {
  const theme = useTheme();
  const power = useDeviceBattery();
  const known = power.batteryLevel >= 0;
  const sample = SIMULATION && !known;
  const level = sample ? SAMPLE_BATTERY.level : power.batteryLevel;
  const charging = sample ? SAMPLE_BATTERY.charging : power.batteryState === BatteryState.CHARGING;
  const badge = batteryBadge(level, charging);
  if (!badge) return null;

  const iconColor =
    badge.tone === 'critical'
      ? theme.critical
      : badge.tone === 'warning'
        ? theme.warning
        : badge.tone === 'charging'
          ? theme.accent
          : theme.muted;
  const textColor = badge.tone === 'critical' ? theme.critical : badge.tone === 'warning' ? theme.warning : theme.muted;

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Battery ${badge.text}${badge.tone === 'charging' ? ', charging' : ''}`}>
      <IconSymbol name={badge.icon} size={22} color={iconColor} />
      <Text style={[styles.text, { color: textColor }]}>{badge.text}</Text>
    </View>
  );
}

/** The timer or pomodoro that ends first on this dashboard, else a running stopwatch, else nothing. A tap opens its page. */
function TimerHead({ onOpen }: { onOpen?: (id: string) => void }) {
  const shown = headTimer(useTimerEntries(), useDashboardId() ?? '');
  return shown ? <RunningHead entry={shown.entry} onPress={() => onOpen?.(shown.widgetId)} /> : null;
}

function RunningHead({ entry, onPress }: { entry: TimerEntry; onPress: () => void }) {
  const theme = useTheme();
  const anchor = entry.kind === 'stopwatch' ? (entry.startedAt ?? 0) - entry.elapsed : (runningEnd(entry) ?? 0);
  const now = useTicker(true, 1000, anchor);
  const text = headText(entry, now);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${entry.kind === 'stopwatch' ? 'Stopwatch' : entry.kind === 'pomodoro' ? 'Pomodoro' : 'Timer'} ${text}, open its page`}
      style={styles.row}>
      <IconSymbol name={entry.kind === 'stopwatch' ? 'stopwatch' : 'hourglass'} size={16} color={theme.accent} />
      <Text style={[styles.text, { color: theme.accent }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  widgets: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  clock: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  text: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  suffix: { fontSize: 10, fontWeight: '600' },
});
