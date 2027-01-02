import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { usePageLive } from '@/lib/dashboard-context';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { BLINK_HALF_PERIOD_MS, type StatusLook } from '@/lib/widget-logic';

/** The space the card's frame takes: padding all around and the title line (with the gap under it) on top, if any. */
export interface CardInsets {
  padding: number;
  header: number;
  /** A small cell: less padding, a smaller title. */
  compact: boolean;
}

const NORMAL: CardInsets = { padding: 14, header: 24, compact: false };
const COMPACT: CardInsets = { padding: 8, header: 18, compact: true };
/** Small text over a dark picture (a cover), in both themes. */
export const ON_IMAGE_TEXT = '#ffffff';
export const ON_IMAGE_MUTED = 'rgba(255, 255, 255, 0.78)';
/** Under the title over a picture, so it reads on a light one too. */
const TITLE_SHADOW = { textShadowColor: 'rgba(0, 0, 0, 0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 } as const;

/** Cells narrower or lower than this (px) get the compact card. */
const COMPACT_BELOW = 120;

export function cardInsets(width: number, height: number, titled = true): CardInsets {
  const insets = Math.min(width, height) < COMPACT_BELOW ? COMPACT : NORMAL;
  return titled ? insets : { ...insets, header: 0 };
}

/**
 * The room left inside the card for the widget's content; widgets size their content from it. Without a title
 * (titled false) the content gets the header's room too.
 */
export function cardInner(
  width: number,
  height: number,
  titled = true,
): CardInsets & { width: number; height: number } {
  const insets = cardInsets(width, height, titled);
  return {
    ...insets,
    width: Math.max(0, width - 2 * insets.padding),
    height: Math.max(0, height - 2 * insets.padding - insets.header),
  };
}

/**
 * The frame of every widget: rounded card and a small title, their look by the widget style (corners, border, the title
 * in capitals with an accent dot or as typed). Without a title there is
 * no header line; a badge then sits in the top right corner over the content.
 */
export function WidgetCard({
  title,
  accent,
  width,
  height,
  badge,
  badgeColor,
  alert,
  background,
  onImage = false,
  ink,
  children,
}: {
  /** Left out: no header line (see cardInner). */
  title: string | undefined;
  accent: string;
  width: number;
  height: number;
  /** Short text at the right of the title, e.g. "stale" or "critical". */
  badge?: string;
  /** Color of the badge (e.g. the status color); muted when left out. */
  badgeColor?: string;
  /** Warning or critical: a frame in the status color, blinking (critical only) when the widget says so; also a timer that is up, in its own color. */
  alert?: Pick<NonNullable<StatusLook['alert']>, 'color' | 'blink'>;
  /**
   * Drawn over the whole card under everything else, e.g. a cover; a dark one, so the title and the badge turn light.
   */
  background?: ReactNode;
  /** The background is a picture (a cover): the title and the badge light, with a shadow. Else theirs. */
  onImage?: boolean;
  /** The background is a color of the widget's own (not over a picture): the title and the badge in these. */
  ink?: { muted: string; line: string };
  children: ReactNode;
}) {
  const theme = useTheme();
  const shape = useWidgetShape();
  const insets = cardInsets(width, height, title !== undefined);
  const radius = insets.compact ? shape.compactRadius : shape.radius;
  const bordered = shape.border === 'always' || theme.scheme === 'light';
  const muted = onImage ? ON_IMAGE_TEXT : (ink?.muted ?? theme.muted);
  const badgeText = badge && (
    <Text
      style={[
        styles.badge,
        shape.badgeOutline ? styles.badgeOutline : styles.badgePlain,
        { color: badgeColor ?? muted, borderColor: badgeColor ?? (onImage ? ON_IMAGE_MUTED : (ink?.line ?? theme.line)) },
        onImage && TITLE_SHADOW,
      ]}>
      {badge}
    </Text>
  );

  return (
    <View
      style={[
        styles.card,
        {
          width,
          height,
          padding: insets.padding,
          borderRadius: radius,
          borderWidth: bordered ? StyleSheet.hairlineWidth * 2 : 0,
          backgroundColor: theme.card,
          borderColor: theme.line,
        },
      ]}>
      {background && (
        <View pointerEvents="none" style={styles.background}>
          {background}
        </View>
      )}
      {title !== undefined && (
        <View style={[styles.header, { height: insets.header }]}>
          {shape.titleDot && <View style={[styles.dot, { backgroundColor: accent }]} />}
          <Text
            style={[
              styles.title,
              shape.titleCaps ? styles.titleCaps : styles.titlePlain,
              insets.compact && (shape.titleCaps ? styles.compactTitleCaps : styles.compactTitlePlain),
              { color: muted },
              onImage && TITLE_SHADOW,
            ]}
            numberOfLines={1}>
            {shape.titleCaps ? title.toUpperCase() : title}
          </Text>
          {badgeText}
        </View>
      )}
      {children}
      {title === undefined && badgeText && (
        <View pointerEvents="none" style={[styles.corner, { top: insets.padding / 2, right: insets.padding / 2 }]}>
          {badgeText}
        </View>
      )}
      {alert && (
        <AlertFrame
          color={alert.color}
          halfPeriod={alert.blink ? BLINK_HALF_PERIOD_MS : 0}
          radius={radius - 1}
        />
      )}
    </View>
  );
}

/**
 * The frame of a card at warning or critical. It pulses smoothly (not a hard on/off) when halfPeriod is set; with
 * "reduce motion" on in the system it stays still, the color and the badge still say it.
 */
function AlertFrame({ color, halfPeriod, radius }: { color: string; halfPeriod: number; radius: number }) {
  const reduceMotion = useReducedMotion();
  const live = usePageLive();
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.value = 1;
    if (halfPeriod > 0 && !reduceMotion && live) {
      opacity.value = withRepeat(
        withTiming(0.15, { duration: halfPeriod, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    }
    return () => cancelAnimation(opacity);
  }, [halfPeriod, reduceMotion, opacity, live]);

  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.frame, { borderColor: color, borderRadius: radius }, pulse]}
    />
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  frame: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: 2 },
  background: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 4 },
  corner: { position: 'absolute' },
  title: { flex: 1 },
  titleCaps: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2 },
  titlePlain: { fontSize: 13, lineHeight: 16, fontWeight: '500' },
  compactTitleCaps: { fontSize: 10, letterSpacing: 0.8 },
  compactTitlePlain: { fontSize: 11, lineHeight: 14 },
  badge: { fontSize: 10, fontWeight: '600', overflow: 'hidden' },
  badgeOutline: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 5 },
  badgePlain: { fontSize: 11, lineHeight: 16 },
});
