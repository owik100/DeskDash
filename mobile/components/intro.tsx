import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useId, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import {
  BAR_HEIGHT,
  BAR_WIDTH,
  BAR_X,
  BAR_YS,
  INTRO_BAR_MS,
  INTRO_FADE_MS,
  INTRO_HOLD_MS,
  INTRO_STAGGER_MS,
  MARK_BG,
  MARK_CLIP,
  MARK_INK,
  MARK_VIEW_BOX,
} from '@/constants/brand-mark';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Each bar starts this much after the one above it, and takes BAR_MS to reach across (the same in the admin panel). */
const STAGGER_MS = INTRO_STAGGER_MS;
const BAR_MS = INTRO_BAR_MS;
const ASSEMBLE_MS = STAGGER_MS * (BAR_YS.length - 1) + BAR_MS;
const HOLD_MS = INTRO_HOLD_MS;
const FADE_MS = INTRO_FADE_MS;
/** The mark's size, as on the splash screen before it (app.json, expo-splash-screen imageWidth). */
const SIZE = 200;

/**
 * The opening at every start, over the app as it loads: on the splash screen's color, the five bars of the mark
 * slide in from the left one after another and make "DD", then it fades out to the app. It waits for `ready` (the
 * saved state read) before fading, so the screen under it is the right one. With reduced motion on: the mark
 * still, then the fade.
 */
export function Intro({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduced = useReducedMotion();
  const clipId = `deskdash-intro${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const progress = useSharedValue(0);
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);
  const [assembled, setAssembled] = useState(false);
  const started = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(holdTimer.current), []);

  // Starts once the overlay is on screen, so the splash screen gives way to the same color.
  function begin() {
    if (started.current) return;
    started.current = true;
    SplashScreen.hideAsync().catch(() => {});
    progress.value = reduced ? ASSEMBLE_MS : withTiming(ASSEMBLE_MS, { duration: ASSEMBLE_MS, easing: Easing.linear });
    holdTimer.current = setTimeout(() => setAssembled(true), (reduced ? 0 : ASSEMBLE_MS) + HOLD_MS);
  }

  useEffect(() => {
    if (!assembled || !ready) return;
    opacity.value = withTiming(0, { duration: FADE_MS, easing: Easing.out(Easing.quad) });
    if (!reduced) scale.value = withTiming(1.08, { duration: FADE_MS, easing: Easing.in(Easing.quad) });
    const timer = setTimeout(onDone, FADE_MS);
    return () => clearTimeout(timer);
  }, [assembled, ready, reduced, onDone, opacity, scale]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, fade]} onLayout={begin} accessible={false}>
      <Animated.View style={grow}>
        <Svg width={SIZE} height={SIZE} viewBox={MARK_VIEW_BOX}>
          <Defs>
            <ClipPath id={clipId}>
              <Path fillRule="evenodd" clipRule="evenodd" d={MARK_CLIP} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${clipId})`}>
            {BAR_YS.map((y, index) => (
              <Bar key={y} y={y} index={index} progress={progress} />
            ))}
          </G>
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** One bar: grows from the left edge across the mark, easing out, in its turn. */
function Bar({ y, index, progress }: { y: number; index: number; progress: SharedValue<number> }) {
  const animatedProps = useAnimatedProps(() => {
    const p = Math.min(1, Math.max(0, (progress.value - index * STAGGER_MS) / BAR_MS));
    return { width: BAR_WIDTH * (1 - Math.pow(1 - p, 3)) };
  });
  return <AnimatedRect x={BAR_X} y={y} width={0} height={BAR_HEIGHT} fill={MARK_INK} animatedProps={animatedProps} />;
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: MARK_BG, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
});
