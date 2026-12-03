import { memo, useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The ring is open at the bottom: 270° from bottom left, over the top, to bottom right. */
const SWEEP = 0.75;
const START_ANGLE = 135;

/** Glow: wider, fainter copies of the value arc under it. Width added to the stroke, and opacity. */
const GLOW_LAYERS = [
  { extra: 12, opacity: 0.07 },
  { extra: 6, opacity: 0.14 },
];

export interface RingProps {
  size: number;
  /** 0-1, or null for no value (only the track is drawn). */
  fraction: number | null;
  color: string;
  track: string;
  /** 0 turns the glow off; 1 is full. */
  glow: number;
  stroke?: number;
  /** Shown in the middle. */
  children?: ReactNode;
}

/** A gauge ring: a grey track and an arc in the accent color that moves smoothly to each new value. */
export const Ring = memo(function Ring({ size, fraction, color, track, glow, stroke = 9, children }: RingProps) {
  const pad = (stroke + (glow > 0 ? GLOW_LAYERS[0].extra : 0)) / 2;
  const radius = size / 2 - pad;
  const circumference = 2 * Math.PI * radius;
  const arc = circumference * SWEEP;
  const center = size / 2;

  const progress = useSharedValue(fraction ?? 0);
  useEffect(() => {
    progress.value = withTiming(fraction ?? 0, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [fraction, progress]);

  const common = {
    cx: center,
    cy: center,
    r: radius,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeDasharray: `${arc} ${circumference}`,
    rotation: START_ANGLE,
    originX: center,
    originY: center,
  };

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle {...common} stroke={track} strokeWidth={stroke} />
        {fraction !== null && (
          <>
            {glow > 0 &&
              GLOW_LAYERS.map(layer => (
                <Arc
                  key={layer.extra}
                  common={common}
                  progress={progress}
                  arc={arc}
                  stroke={color}
                  width={stroke + layer.extra}
                  opacity={layer.opacity * glow}
                />
              ))}
            <Arc common={common} progress={progress} arc={arc} stroke={color} width={stroke} opacity={1} />
          </>
        )}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
});

function Arc({
  common,
  progress,
  arc,
  stroke,
  width,
  opacity,
}: {
  common: object;
  progress: SharedValue<number>;
  arc: number;
  stroke: string;
  width: number;
  opacity: number;
}) {
  // One useAnimatedProps per drawn arc: animated props cannot be shared between components.
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: arc * (1 - Math.min(1, Math.max(0, progress.value))),
  }));

  return (
    <AnimatedCircle
      {...common}
      stroke={stroke}
      strokeWidth={width}
      strokeOpacity={opacity}
      animatedProps={animatedProps}
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
