import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme-preference';
import { connectionLight, connectionLightText } from '@/lib/connection-light';
import { useConnection } from '@/lib/desk-provider';

/** How long the bar stays after it is shown or last touched. */
const SHOWN_MS = 5000;
const SLIDE_MS = 180;
/** At least as high as the bar with its padding. */
const AWAY = 72;

export interface HiddenBarState {
  open: boolean;
  /** Shows the bar, or keeps it as long again. */
  show: () => void;
  hide: () => void;
}

/** The bar of a dashboard that hides it: there at first, to be seen, and then only when it is asked for. */
export function useHiddenBar(hidden: boolean): HiddenBarState {
  const [open, setOpen] = useState(true);
  const [touched, setTouched] = useState(0);

  useEffect(() => {
    if (!hidden || !open) return;
    const timer = setTimeout(() => setOpen(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [hidden, open, touched]);

  const show = useCallback(() => {
    setOpen(true);
    setTouched(n => n + 1);
  }, []);
  const hide = useCallback(() => setOpen(false), []);
  return useMemo(() => ({ open, show, hide }), [open, show, hide]);
}

/**
 * The line at the top of the screen, in the padding over the grid, and the bar it opens, which lies over the grid, so the
 * widgets keep their size. While the PC is not reached, the connection dot is beside the line: without it nothing would
 * say that the readings may be old. The bar stays mounted while it is away, as the list of dashboards opens from it.
 */
export function HiddenBar({ state: { open, show }, children }: { state: HiddenBarState; children: ReactNode }) {
  const theme = useTheme();
  const light = connectionLight(useConnection());
  const reduced = useReducedMotion();
  const shown = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    shown.value = reduced ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: SLIDE_MS });
  }, [open, reduced, shown]);
  const slide = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (shown.value - 1) * AWAY }] }));

  return (
    <>
      <View style={styles.top} pointerEvents="box-none">
        {/* On the touch itself: a pull down begins with one too. onPress is for a screen reader and the keyboard. */}
        <Pressable
          onPressIn={show}
          onPress={show}
          accessibilityRole="button"
          accessibilityLabel={light === 'connected' ? 'Show the top bar' : `Show the top bar. ${connectionLightText(light)}`}
          style={styles.handle}>
          <View style={[styles.line, { backgroundColor: theme.muted }]} />
          {light !== 'connected' && (
            <View style={[styles.dot, { backgroundColor: light === 'connecting' ? theme.warning : theme.critical }]} />
          )}
        </Pressable>
      </View>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!open}
        // Every touch in it keeps it longer; it is not taken from the buttons.
        onStartShouldSetResponderCapture={() => {
          show();
          return false;
        }}
        style={[styles.bar, { backgroundColor: theme.bg, borderColor: theme.line }, slide]}>
        {children}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', zIndex: 4 },
  // A little over the widgets too: the padding alone is hard to hit.
  handle: { width: 112, height: 20, paddingTop: 4, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  line: { width: 40, height: 4, borderRadius: 2, opacity: 0.6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: -2 },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
    elevation: 8,
    paddingTop: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
});
