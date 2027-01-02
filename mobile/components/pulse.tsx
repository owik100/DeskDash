import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { usePageLive } from '@/lib/dashboard-context';

const HALF_PERIOD = 900;
const FAINTEST = 0.4;

/**
 * Fades its content slowly out and in while `on`, for something still on its way; without it the content just shows, so
 * the same content goes on when it has come. Still with "reduce motion" on in the system.
 */
export function Pulse({ on, style, children }: { on: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const live = usePageLive();
  const moves = !useReducedMotion() && on && live;
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.value = moves
      ? withRepeat(withTiming(FAINTEST, { duration: HALF_PERIOD, easing: Easing.inOut(Easing.sin) }), -1, true)
      : withTiming(1, { duration: 250 });
    return () => cancelAnimation(opacity);
  }, [moves, opacity]);

  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[style, pulse]}>{children}</Animated.View>;
}
