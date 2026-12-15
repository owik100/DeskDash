import { BatteryState, usePowerState } from 'expo-battery';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { SIMULATION } from '@/constants/simulation';
import { useTheme } from '@/hooks/use-theme-preference';
import { batteryBadge, SAMPLE_BATTERY } from '@/lib/battery-badge';
import { findHeadKind } from '@/lib/protocol/head-kinds';
import type { DashboardHead } from '@/lib/protocol/types';

/**
 * The micro widget in the top bar, after the connection dot. Renders nothing without a head, for a kind this app
 * doesn't know (a newer panel, an older app) or when the widget has nothing to show.
 */
export function HeadSlot({ head }: { head?: DashboardHead }): ReactNode {
  switch (findHeadKind(head?.kind)?.kind) {
    case 'battery':
      return <BatteryHead />;
    default:
      return null;
  }
}

/** The device's battery: the percent and an icon, with a bolt while it charges. */
function BatteryHead() {
  const theme = useTheme();
  const power = usePowerState();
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  text: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
