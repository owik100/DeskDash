import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/hooks/use-theme-preference';
import { useWidgetShape } from '@/hooks/use-widget-style';
import { PICTURE_GAP, TIME_LINE } from '@/lib/timers/time-card';
import { REPEAT_AFTER_MS, REPEAT_EVERY_MS } from '@/lib/widget-logic';

/** The big digits of a stopwatch or a timer. */
export function TimeText({ text, size, color }: { text: string; size: number; color: string }) {
  const { numberWeight } = useWidgetShape();
  return (
    <Text
      style={[styles.time, { color, fontWeight: numberWeight, fontSize: size, lineHeight: Math.round(size * TIME_LINE) }]}
      numberOfLines={1}
      allowFontScaling={false}>
      {text}
    </Text>
  );
}

/** The digits with a picture before them, or over them. */
export function PicturedTime({ picture, above, children }: { picture: ReactNode; above: boolean; children: ReactNode }) {
  if (!picture) return children;
  return (
    <View style={[styles.pictured, !above && styles.beside]}>
      {picture}
      {children}
    </View>
  );
}

/**
 * A button under the time: a rounded square like − and + of the volume; the main one filled with the accent. `repeat`:
 * it acts when touched and goes on while held, else on a tap, with holding for something else (onLongPress).
 */
export function TimeButton({
  icon,
  label,
  size,
  width = size,
  color,
  main = false,
  repeat = false,
  disabled = false,
  onPress,
  onLongPress,
}: {
  icon: ComponentProps<typeof IconSymbol>['name'];
  label: string;
  size: number;
  /** Wider than high; a square when left out. */
  width?: number;
  /** The widget's accent. */
  color: string;
  main?: boolean;
  repeat?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const timers = useRef<{ after?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const stop = () => {
    clearTimeout(timers.current.after);
    clearInterval(timers.current.every);
    timers.current = {};
  };
  useEffect(() => stop, []);
  const hold = () => {
    stop();
    onPress();
    timers.current.after = setTimeout(() => {
      timers.current.every = setInterval(onPress, REPEAT_EVERY_MS);
    }, REPEAT_AFTER_MS);
  };

  return (
    <Pressable
      {...(repeat ? { onPressIn: hold, onPressOut: stop, cancelable: false } : { onPress, onLongPress })}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        {
          width,
          height: size,
          borderRadius: size / 4,
          backgroundColor: main ? color : theme.track,
          opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
        },
      ]}>
      <IconSymbol name={icon} size={Math.round(size * 0.6)} color={main ? theme.card : color} />
    </Pressable>
  );
}

/** The part of a timer still left, as a tint over the whole card: seen from across the room. */
export function TimeFill({ part, color }: { part: number; color: string }) {
  return <View style={[styles.fill, { width: `${part * 100}%`, backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  time: { fontVariant: ['tabular-nums'] },
  pictured: { alignItems: 'center', gap: PICTURE_GAP },
  beside: { flexDirection: 'row' },
  button: { alignItems: 'center', justifyContent: 'center' },
  fill: { height: '100%', opacity: 0.16 },
});
