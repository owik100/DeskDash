import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';

import type { ThemeTokens } from '@/constants/theme';
import { dialNumbers, dialPoint, handAngles, type DialFace } from '@/lib/clock-dial';
import { clockText, type ClockFormat, type WallTime } from '@/lib/clock-text';

interface DialProps {
  face: DialFace;
  /** Diameter. */
  size: number;
  /** Undefined (a zone the device does not know): the dial without hands. */
  time: WallTime | undefined;
  seconds: boolean;
  /** For the digits inside the rings. */
  format: ClockFormat;
  /** Of the hands, or of the rings. */
  color: string;
  theme: ThemeTokens;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i);

/** An analog clock. Drawn anew at each tick, without animation, as the other widgets' bars. */
export function ClockDial(props: DialProps) {
  return (
    <Svg width={props.size} height={props.size}>
      {props.face === 'rings' ? (
        <Rings {...props} />
      ) : (
        <>
          <Marks {...props} />
          <Hands {...props} />
        </>
      )}
    </Svg>
  );
}

function Marks({ face, size, theme }: DialProps) {
  const c = size / 2;

  if (face === 'numbers') {
    const numbers = dialNumbers(size);
    const font = Math.max(8, Math.round(c * (numbers.length === 4 ? 0.3 : 0.21)));
    return (
      <>
        <Circle cx={c} cy={c} r={c} fill={theme.track} />
        {numbers.map(n => {
          const at = dialPoint(c, c * 0.8, n * 30);
          return (
            <SvgText key={n} x={at.x} y={at.y + font * 0.36} fontSize={font} fontWeight="600" textAnchor="middle" fill={theme.text}>
              {n}
            </SvgText>
          );
        })}
      </>
    );
  }

  if (face === 'minimal') {
    const r = Math.max(1.5, size * 0.018);
    return (
      <>
        {[0, 90, 180, 270].map(angle => {
          const at = dialPoint(c, c - r, angle);
          return <Circle key={angle} cx={at.x} cy={at.y} r={r} fill={theme.muted} />;
        })}
      </>
    );
  }

  // Short square-ended bars, as in the DeskDash mark; longer at 12, 3, 6 and 9.
  const width = Math.max(2, size * 0.035);
  return (
    <>
      {HOURS.map(hour => {
        const quarter = hour % 3 === 0;
        const from = dialPoint(c, c * (quarter ? 0.78 : 0.86), hour * 30);
        const to = dialPoint(c, c - 0.5, hour * 30);
        return (
          <Line key={hour} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={quarter ? theme.text : theme.muted} strokeWidth={width} />
        );
      })}
    </>
  );
}

function Hands({ face, size, time, seconds, color, theme }: DialProps) {
  if (!time) return null;
  const c = size / 2;
  const angles = handAngles(time, seconds);
  // On the numbers the hands stay inside them.
  const reach = face === 'numbers' ? 0.62 : 0.74;
  const hand = (angle: number, length: number, width: number, stroke: string, tail = 0) => {
    const from = dialPoint(c, -c * tail, angle);
    const to = dialPoint(c, c * length, angle);
    return <Line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={stroke} strokeWidth={width} strokeLinecap="round" />;
  };
  return (
    <>
      {hand(angles.hour, reach * 0.66, Math.max(2.5, size * 0.05), color)}
      {hand(angles.minute, reach, Math.max(2, size * 0.03), color)}
      {seconds && hand(angles.second, reach + 0.06, Math.max(1, size * 0.012), theme.muted, 0.14)}
      <Circle cx={c} cy={c} r={Math.max(2.5, size * 0.035)} fill={color} />
    </>
  );
}

/** Two rings that fill up: the minutes of the hour outside, the hours of the half day inside; the time in the middle. */
function Rings({ size, time, seconds, format, color, theme }: DialProps) {
  const c = size / 2;
  const width = Math.max(3, size * 0.07);
  const outer = c - width / 2;
  const inner = outer - width * 1.6;
  const angles = time && handAngles(time, seconds);
  const digits = Math.floor((inner - width / 2) * 0.58);

  const ring = (radius: number, angle: number | undefined, opacity: number) => {
    const length = 2 * Math.PI * radius;
    return (
      <>
        <Circle cx={c} cy={c} r={radius} fill="none" stroke={theme.track} strokeWidth={width} />
        {angle !== undefined && angle > 0 && (
          <Circle
            cx={c}
            cy={c}
            r={radius}
            fill="none"
            stroke={color}
            strokeOpacity={opacity}
            strokeWidth={width}
            strokeDasharray={`${(length * angle) / 360} ${length}`}
            rotation={-90}
            originX={c}
            originY={c}
          />
        )}
      </>
    );
  };
  const dot = angles && seconds ? dialPoint(c, outer, angles.second) : undefined;

  return (
    <>
      {ring(outer, angles?.minute, 1)}
      {ring(inner, angles?.hour, 0.55)}
      {dot && <Circle cx={dot.x} cy={dot.y} r={width * 0.5} fill={theme.muted} stroke={theme.card} strokeWidth={1.5} />}
      {time && digits >= 10 && (
        <SvgText x={c} y={c + digits * 0.36} fontSize={digits} fontWeight="600" textAnchor="middle" fill={theme.text}>
          {clockText(time, format).time}
        </SvgText>
      )}
    </>
  );
}
