import { memo, useId, useMemo } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import type { HistoryPoint } from '@/lib/protocol/client';
import { sparklinePaths } from '@/lib/sparkline-path';

export interface SparklineProps {
  points: readonly HistoryPoint[];
  width: number;
  height: number;
  color: string;
  min?: number;
  max?: number;
  /** Seconds shown, ending at the newest reading. */
  window?: number;
}

/** A small line chart of the last readings, with a gradient under the line. */
export const Sparkline = memo(function Sparkline({
  points,
  width,
  height,
  color,
  min = 0,
  max = 100,
  window = 60,
}: SparklineProps) {
  // SVG ids are global in the document; useId gives ":r1:", which url(#...) does not accept.
  const gradientId = `spark${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { line, area } = useMemo(
    () => sparklinePaths(points, { width, height, min, max, window, maxGap: 5, inset: 1.5 }),
    [points, width, height, min, max, window],
  );

  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.32} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {area !== '' && <Path d={area} fill={`url(#${gradientId})`} />}
      {line !== '' && (
        <Path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      )}
    </Svg>
  );
});
