import {
  addBatteryLevelListener,
  addBatteryStateListener,
  BatteryState,
  getBatteryLevelAsync,
  getBatteryStateAsync,
} from 'expo-battery';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { SIMULATION } from '@/constants/simulation';
import { useTheme } from '@/hooks/use-theme-preference';
import { batteryBadge, SAMPLE_BATTERY } from '@/lib/battery-badge';
import { clockFormatOf, clockText, msToNextMinute } from '@/lib/clock-text';
import { findHeadKind } from '@/lib/protocol/head-kinds';
import type { HeadWidget } from '@/lib/protocol/types';

/**
 * The mini widgets at the right edge of the top bar, in the dashboard's order. A kind this app doesn't know (a newer
 * panel, an older app) is skipped; with nothing to draw there is nothing at all.
 */
export function HeadWidgets({ head }: { head?: HeadWidget[] }): ReactNode {
  const items = (head ?? []).flatMap((widget, i) => {
    const kind = findHeadKind(widget?.kind)?.kind;
    if (kind === 'clock') return [<ClockHead key={i} config={widget.config} />];
    if (kind === 'battery') return [<BatteryHead key={i} />];
    return [];
  });
  return items.length === 0 ? null : <View style={styles.widgets}>{items}</View>;
}

/** The device's time, refreshed on every minute boundary and when the app comes back to the front. */
function ClockHead({ config }: { config: HeadWidget['config'] }) {
  const theme = useTheme();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(tick, msToNextMinute(new Date()));
    };
    const tick = () => {
      setNow(new Date());
      arm();
    };
    arm();
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      setNow(new Date());
      arm();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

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

const styles = StyleSheet.create({
  widgets: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  clock: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  text: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  suffix: { fontSize: 10, fontWeight: '600' },
});
