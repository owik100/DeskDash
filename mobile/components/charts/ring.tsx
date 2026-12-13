import { memo, useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { litSegments } from '@/lib/ring-segments';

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
  /**
   * 0: one smooth arc that moves to each new value. More: the ring is cut into this many short bars, like the bars of
   * the DeskDash mark, and the value lights whole ones.
   */
  segments?: number;
  /** Shown in the middle. */
  children?: ReactNode;
}

/** A gauge ring: a grey track and an arc in the accent color that moves smoothly to each new value. */
export const Ring = memo(function Ring({ size, fraction, color, track, glow, stroke = 9, segments = 0, children }: RingProps) {
  if (segments > 0) {
    return (
      <SegmentedRing size={size} fraction={fraction} color={color} track={track} stroke={stroke} segments={segments}>
        {children}
      </SegmentedRing>
    );
  }
  return (
    <SmoothRing size={size} fraction={fraction} color={color} track={track} glow={glow} stroke={stroke}>
      {children}
    </SmoothRing>
  );
});

function SmoothRing({ size, fraction, color, track, glow, stroke, children }: Required<Omit<RingProps, 'children' | 'segments'>> & { children?: ReactNode }) {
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
}

/** Share of each segment's length left empty between it and the next. */
const SEGMENT_GAP = 0.32;

/**
 * The ring as a row of short square-ended bars over the same 270°. A new value lights or darkens whole bars, without
 * an animation: the step is the motion.
 */
function SegmentedRing({
  size,
  fraction,
  color,
  track,
  stroke,
  segments,
  children,
}: {
  size: number;
  fraction: number | null;
  color: string;
  track: string;
  stroke: number;
  segments: number;
  children?: ReactNode;
}) {
  const radius = size / 2 - stroke / 2;
  const circumference = 2 * Math.PI * radius;
  const step = (circumference * SWEEP) / segments;
  const dash = step * (1 - SEGMENT_GAP);
  const center = size / 2;
  const lit = litSegments(fraction, segments);
  // The gap shared between the two ends, so the first and the last bar sit symmetric about the opening.
  const shift = ((step - dash) / 2 / circumference) * 360;

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        {Array.from({ length: segments }, (_, i) => (
          <Circle
            key={i}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={i < lit ? color : track}
            strokeWidth={stroke}
            strokeDasharray={`${dash} ${circumference}`}
            rotation={START_ANGLE + shift + (i * SWEEP * 360) / segments}
            originX={center}
            originY={center}
          />
        ))}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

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
