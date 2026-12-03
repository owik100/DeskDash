import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';

export const CARD_PADDING = 14;
/** Height of the title line with the gap under it. */
export const CARD_HEADER = 24;

/** The frame of every widget: rounded card, thin border, a small title with an accent dot. */
export function WidgetCard({
  title,
  accent,
  width,
  height,
  badge,
  badgeColor,
  children,
}: {
  title: string;
  accent: string;
  width: number;
  height: number;
  /** Short text at the right of the title, e.g. "stale" or "critical". */
  badge?: string;
  /** Color of the badge (e.g. the status color); muted when left out. */
  badgeColor?: string;
  children: ReactNode;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.card, { width, height, backgroundColor: theme.card, borderColor: theme.line }]}>
      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={[styles.title, { color: theme.muted }]} numberOfLines={1}>
          {title.toUpperCase()}
        </Text>
        {badge && (
          <Text style={[styles.badge, { color: badgeColor ?? theme.muted, borderColor: badgeColor ?? theme.line }]}>
            {badge}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth * 2,
    padding: CARD_PADDING,
    overflow: 'hidden',
  },
  header: { height: CARD_HEADER, flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 4 },
  title: { flex: 1, fontSize: 11, fontWeight: '600', letterSpacing: 1.2 },
  badge: {
    fontSize: 10,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
});
