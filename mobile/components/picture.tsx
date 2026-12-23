import Svg, { Path } from 'react-native-svg';

import { hourglassShapes, pictureShapes, stopwatchShapes, type Shape } from '@/lib/timers/pictures';
import { skyShapes, type Sky } from '@/lib/weather/pictures';

export function Shapes({ shapes, size }: { shapes: readonly Shape[]; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {shapes.map((shape, i) => (
        <Path
          key={i}
          d={shape.d}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

/** A picture of a reminder (lib/timers/pictures.ts). `resting`: eyes closed; `part`: how full the glass is. */
export function Picture({ name, size, resting, part }: { name: string; size: number; resting?: boolean; part?: number }) {
  return <Shapes shapes={pictureShapes(name, resting, part)} size={size} />;
}

/** The hourglass of a timer: `part` of the sand is still on top. */
export function Hourglass({ size, part, running }: { size: number; part: number; running: boolean }) {
  return <Shapes shapes={hourglassShapes(part, running)} size={size} />;
}

/** What the sky looks like (lib/weather/pictures.ts); `day`: with the sun, else the moon. */
export function SkyPicture({ sky, day, size }: { sky: Sky; day: boolean; size: number }) {
  return <Shapes shapes={skyShapes(sky, day)} size={size} />;
}

/** The stopwatch, its hand at the seconds of `ms`. */
export function StopwatchPicture({ size, ms }: { size: number; ms: number }) {
  return <Shapes shapes={stopwatchShapes(ms)} size={size} />;
}
