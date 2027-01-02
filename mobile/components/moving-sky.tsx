import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Shapes, SkyPicture } from '@/components/picture';
import { usePageLive } from '@/lib/dashboard-context';
import { skyLayers, type Motion, type Sky, type SkyShape } from '@/lib/weather/pictures';

/** One way of each motion, in ms: slow, so the card does not draw the eye from the rest of the dashboard. */
const TIME: Record<Motion, number> = { turn: 12_000, glow: 2600, drift: 4200, fall: 1300, snow: 2800, flash: 160 };
/** Between two flashes of lightning. */
const FLASH_EVERY = 5000;

/**
 * The picture of the sky, moving gently: each part that moves alike is a layer of its own, and only layers are moved, so
 * nothing is drawn again. Still with "reduce motion" on in the system.
 */
export function MovingSky({ sky, day, size }: { sky: Sky; day: boolean; size: number }) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <SkyPicture sky={sky} day={day} size={size} />;
  return (
    <View style={{ width: size, height: size }}>
      {skyLayers(sky, day).map((layer, i) =>
        layer.motion ? (
          // Another sky has other layers: they start anew, not with the motion of the last one.
          <Layer key={`${sky}${i}`} motion={layer.motion} shapes={layer.shapes} size={size} />
        ) : (
          <View key={`${sky}${i}`} style={StyleSheet.absoluteFill}>
            <Shapes shapes={layer.shapes} size={size} />
          </View>
        ),
      )}
    </View>
  );
}

function Layer({ motion, shapes, size }: { motion: Motion; shapes: readonly SkyShape[]; size: number }) {
  /** 0 to 1: how far along its motion the layer is. */
  const progress = useSharedValue(0);
  const live = usePageLive();

  useEffect(() => {
    if (!live) return;
    const duration = TIME[motion];
    progress.value = 0;
    if (motion === 'flash') {
      const blink = withSequence(withTiming(1, { duration }), withTiming(0, { duration }));
      progress.value = withRepeat(withDelay(FLASH_EVERY, blink), -1);
    } else {
      const back = motion === 'glow' || motion === 'drift';
      progress.value = withRepeat(withTiming(1, { duration, easing: back ? Easing.inOut(Easing.sin) : Easing.linear }), -1, back);
    }
    return () => cancelAnimation(progress);
  }, [motion, progress, live]);

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    // Of the 24 units the picture is drawn in.
    const unit = size / 24;
    switch (motion) {
      case 'turn':
        // To the next ray: eight of them look the same then.
        return { opacity: 1, transform: [{ rotate: `${p * 45}deg` }] };
      case 'glow':
        return { opacity: 1 - 0.45 * p, transform: [] };
      case 'drift':
        return { opacity: 1, transform: [{ translateX: (p - 0.5) * 1.2 * unit }] };
      case 'fall':
      case 'snow':
        // Out of the cloud, and gone before the next ones come.
        return { opacity: Math.min(1, 4 * p, 4 * (1 - p)), transform: [{ translateY: (p - 0.5) * 2.4 * unit }] };
      case 'flash':
        return { opacity: 1 - 0.7 * p, transform: [] };
    }
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Shapes shapes={shapes} size={size} />
    </Animated.View>
  );
}
