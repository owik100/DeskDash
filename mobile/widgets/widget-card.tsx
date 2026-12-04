import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme-preference';

/** The space the card's frame takes: padding all around and the title line (with the gap under it) on top. */
export interface CardInsets {
  padding: number;
  header: number;
  /** A small cell: less padding, a smaller title. */
  compact: boolean;
}

const NORMAL: CardInsets = { padding: 14, header: 24, compact: false };
const COMPACT: CardInsets = { padding: 8, header: 18, compact: true };
/** Cells narrower or lower than this (px) get the compact card. */
const COMPACT_BELOW = 120;

export function cardInsets(width: number, height: number): CardInsets {
  return Math.min(width, height) < COMPACT_BELOW ? COMPACT : NORMAL;
}

/** The room left inside the card for the widget's content; widgets size their content from it. */
export function cardInner(width: number, height: number): CardInsets & { width: number; height: number } {
  const insets = cardInsets(width, height);
  return {
    ...insets,
    width: Math.max(0, width - 2 * insets.padding),
    height: Math.max(0, height - 2 * insets.padding - insets.header),
  };
}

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
  const insets = cardInsets(width, height);

  return (
    <View
      style={[
        styles.card,
        insets.compact && styles.compactCard,
        { width, height, padding: insets.padding, backgroundColor: theme.card, borderColor: theme.line },
      ]}>
      <View style={[styles.header, { height: insets.header }]}>
        <View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={[styles.title, insets.compact && styles.compactTitle, { color: theme.muted }]} numberOfLines={1}>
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
    overflow: 'hidden',
  },
  compactCard: { borderRadius: 14 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 4 },
  title: { flex: 1, fontSize: 11, fontWeight: '600', letterSpacing: 1.2 },
  compactTitle: { fontSize: 10, letterSpacing: 0.8 },
  badge: {
    fontSize: 10,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
});
