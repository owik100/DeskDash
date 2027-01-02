import { startTransition, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, type GestureResponderHandlers, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { PageLiveContext } from '@/lib/dashboard-context';
import { swipeOffset, swipeStarts, swipeStep } from '@/lib/page-swipe';

const SLIDE = { duration: 200, easing: Easing.out(Easing.cubic) };
/** The pages beside the open one are made this long after it opened, so they do not slow it down. */
const REST_MS = 400;

interface Swipe {
  index: number;
  count: number;
  /** The width of the screen: a page's place is its index times this. */
  width: number;
  go: (to: number) => void;
  /** Any touch on the page, also one that is no swipe. */
  onTouch: () => void;
  /** A swipe towards this page began, or (undefined) it was taken back. */
  onTowards: (index: number | undefined) => void;
}

/** Takes the swipes. One for all the time: made again in the middle of a swipe, it would forget it. */
function createSwiper(scroll: SharedValue<number>) {
  let now: Swipe | undefined;
  // How far the finger was when the swipe was taken: React Native counts dx from there on again.
  let before = 0;
  /** Whether the pages move with this swipe. */
  let begun = false;
  /** The page a swipe is already sliding to. */
  let heading: number | undefined;
  const back = () => {
    if (!now) return;
    scroll.set(withTiming(now.index * now.width, SLIDE));
    now.onTowards(undefined);
  };
  const follow = (dx: number) => {
    if (now) scroll.set(now.index * now.width - swipeOffset(dx, now.index, now.count));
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
    // Nothing moves yet: this comes also when what was touched first keeps its touch (a slider), and then no more does.
    onPanResponderGrant: () => {
      begun = false;
    },
    onPanResponderMove: (_event, g) => {
      const dx = before + g.dx;
      if (!begun) {
        begun = true;
        heading = undefined;
        if (now) now.onTowards(now.index + (dx < 0 ? 1 : -1));
      }
      follow(dx);
    },
    onPanResponderRelease: (_event, g) => {
      const step = swipeStep(before + g.dx, g.vx);
      const to = (now?.index ?? 0) + step;
      if (!now || step === 0 || to < 0 || to >= now.count) {
        back();
        return;
      }
      heading = to;
      scroll.set(withTiming(to * now.width, SLIDE));
      now.go(to);
    },
    onPanResponderTerminate: back,
  });

  return {
    handlers: panHandlers as GestureResponderHandlers,
    update: (swipe: Swipe) => {
      now = swipe;
    },
    /** Whether a swipe is taking the pages there already; asked once per change. */
    arrives: (index: number) => {
      const yes = heading === index;
      heading = undefined;
      return yes;
    },
  };
}

export interface Pager {
  handlers: GestureResponderHandlers;
  /** How far the row of pages is scrolled, px. */
  scroll: SharedValue<number>;
  /** Whether this page is made: the open one, and those beside it once it rests. */
  made: (id: string) => boolean;
  /** Whether it is at work (PageLiveContext). */
  live: (id: string) => boolean;
}

/**
 * The pages in a row, and the swipe along it. The page goes with the finger and the next one comes with it: the pages beside
 * the open one are made ready while nothing happens, but wait, and the one a swipe goes to starts its work when it begins.
 */
export function usePager({
  ids,
  index,
  width,
  go,
  onTouch,
}: { ids: readonly string[] } & Pick<Swipe, 'index' | 'width' | 'go' | 'onTouch'>): Pager {
  const open = ids[index] as string | undefined;
  const scroll = useSharedValue(index * width);
  const [kept, setKept] = useState<readonly string[]>([]);
  const [towards, setTowards] = useState<string>();
  const [swiper] = useState(() => createSwiper(scroll));

  useLayoutEffect(() =>
    swiper.update({
      index,
      count: ids.length,
      width,
      go,
      onTouch,
      // Of less weight than following the finger.
      onTowards: to => startTransition(() => setTowards(to === undefined ? undefined : ids[to])),
    }),
  );

  // Opened in another way (the bar, a message): the new page comes from its side. Not when only its place changed.
  const before = useRef({ open, index, width });
  useLayoutEffect(() => {
    const old = before.current;
    before.current = { open, index, width };
    if (old.open === open || old.width !== width) {
      if (old.index !== index || old.width !== width) scroll.set(index * width);
      return;
    }
    if (swiper.arrives(index)) return;
    const side = Math.sign(index - old.index);
    if (Math.abs(index - old.index) > 1) scroll.set((index - side) * width);
    scroll.set(withTiming(index * width, SLIDE));
  }, [open, index, width, scroll, swiper]);

  const beside = [ids[index - 1], open, ids[index + 1]].filter(id => id !== undefined).join('\n');
  useEffect(() => {
    const timer = setTimeout(
      () =>
        startTransition(() => {
          setKept(beside.split('\n'));
          setTowards(undefined);
        }),
      REST_MS,
    );
    return () => clearTimeout(timer);
  }, [beside]);

  return {
    handlers: swiper.handlers,
    scroll,
    made: id => id === open || id === towards || kept.includes(id),
    live: id => id === open || id === towards,
  };
}

/** One page in the row. Only the open one takes touches and is read to a screen reader. */
export function PageSlide({
  place,
  width,
  scroll,
  open,
  live,
  style,
  children,
}: {
  /** Its index among the pages. */
  place: number;
  width: number;
  scroll: SharedValue<number>;
  open: boolean;
  live: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: place * width - scroll.get() }] }));
  return (
    <PageLiveContext.Provider value={live}>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!open}
        aria-hidden={!open}
        style={[style, at]}>
        {children}
      </Animated.View>
    </PageLiveContext.Provider>
  );
}
