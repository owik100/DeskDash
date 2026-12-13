import { memo, useId, useMemo } from 'react';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { useWidgetShape } from '@/hooks/use-widget-style';
import type { HistoryPoint } from '@/lib/protocol/client';
import { sparklinePaths, valueY } from '@/lib/sparkline-path';

export interface SparklineProps {
  points: readonly HistoryPoint[];
  width: number;
  height: number;
  color: string;
  min?: number;
  max?: number;
  /** Seconds shown, ending at the newest reading. */
  window?: number;
  /** Dashed level lines behind the chart, e.g. the warning and critical thresholds. */
  guides?: readonly { value: number; color: string }[];
}

const INSET = 1.5;

/** A line chart of the last readings; under the line a fading gradient, a flat tint or nothing, by the widget style. */
export const Sparkline = memo(function Sparkline({
  points,
  width,
  height,
  color,
  min = 0,
  max = 100,
  window = 60,
  guides,
}: SparklineProps) {
  const { chartFill, chartStroke } = useWidgetShape();
  // SVG ids are global in the document; useId gives ":r1:", which url(#...) does not accept.
  const gradientId = `spark${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { line, area } = useMemo(
    () => sparklinePaths(points, { width, height, min, max, window, maxGap: 5, inset: INSET }),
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
      {guides?.map(guide => {
        const y = valueY(guide.value, { height, min, max, inset: INSET });
        return (
          <Line
            key={`${guide.value}${guide.color}`}
            x1={0}
            x2={width}
            y1={y}
            y2={y}
            stroke={guide.color}
            strokeWidth={1}
            strokeDasharray="4 4"
            strokeOpacity={0.8}
          />
        );
      })}
      {area !== '' && chartFill === 'gradient' && <Path d={area} fill={`url(#${gradientId})`} />}
      {area !== '' && chartFill === 'flat' && <Path d={area} fill={color} fillOpacity={0.14} />}
      {line !== '' && (
        <Path d={line} fill="none" stroke={color} strokeWidth={chartStroke} strokeLinejoin="round" strokeLinecap="round" />
      )}
    </Svg>
  );
});
