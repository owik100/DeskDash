import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { PanResponder, type GestureResponderHandlers, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { swipeOffset, swipeStarts, swipeStep } from '@/lib/page-swipe';

const SLIDE = { duration: 200, easing: Easing.out(Easing.cubic) };

/** The page under the finger and how far it is from its place. */
export interface PageDrag {
  page: SharedValue<string>;
  x: SharedValue<number>;
}

interface Swipe {
  pageId: string | undefined;
  index: number;
  count: number;
  /** The width of the screen: how far a page goes to be out of it. */
  width: number;
  go: (to: number) => void;
  /** Any touch on the page, also one that is no swipe. */
  onTouch: () => void;
}

/** Takes the swipes. One for all the time: made again in the middle of a swipe, it would forget it. */
function createSwiper({ page, x }: PageDrag) {
  let now: Swipe | undefined;
  // How far the finger was when the swipe was taken: React Native counts dx from there on again.
  let before = 0;
  const back = () => x.set(withTiming(0, SLIDE));
  const follow = (dx: number) => {
    if (now) x.set(swipeOffset(dx, now.index, now.count));
  };

  const { panHandlers } = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      before = 0;
      now?.onTouch();
      return false;
    },
    onMoveShouldSetPanResponder: (_event, g) => {
      if (!now || now.count < 2 || !swipeStarts(g.dx, g.dy)) return false;
      before = g.dx;
      return true;
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      follow(before);
      page.set(now?.pageId ?? '');
    },
    onPanResponderMove: (_event, g) => follow(before + g.dx),
    onPanResponderRelease: (_event, g) => {
      const step = swipeStep(before + g.dx, g.vx);
      const to = (now?.index ?? 0) + step;
      if (!now || step === 0 || to < 0 || to >= now.count) {
        back();
        return;
      }
      x.set(withTiming(-step * now.width, SLIDE));
      now.go(to);
    },
    onPanResponderTerminate: back,
  });

  return {
    handlers: panHandlers as GestureResponderHandlers,
    update: (swipe: Swipe) => {
      now = swipe;
    },
  };
}

/**
 * Changing the page by swiping. The page goes with the finger, and when the finger lifts it leaves at once, before the next
 * one is made, so the swipe answers also on a slow phone. What holds its touch itself (a slider) keeps it.
 */
export function usePageSwipe(swipe: Swipe): { handlers: GestureResponderHandlers; drag: PageDrag } {
  const page = useSharedValue('');
  const x = useSharedValue(0);
  const [drag] = useState(() => ({ page, x }));
  const [swiper] = useState(() => createSwiper(drag));
  useLayoutEffect(() => swiper.update(swipe));
  return { handlers: swiper.handlers, drag };
}

/** A page: comes in from the side (from: 1 the right, -1 the left, 0 is there at once) and goes with the finger. */
export function PageSlide({
  id,
  from,
  width,
  drag,
  style,
  children,
}: {
  id: string;
  from: number;
  width: number;
  drag: PageDrag;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const at = useSharedValue(from * width);
  useEffect(() => {
    at.set(withTiming(0, SLIDE));
    // The page before is gone. Its drag too, or it would be out of sight when it is opened again from the bar.
    drag.page.set('');
  }, [at, drag]);
  const place = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get() + (drag.page.get() === id ? drag.x.get() : 0) }],
  }));
  return <Animated.View style={[style, place]}>{children}</Animated.View>;
}
