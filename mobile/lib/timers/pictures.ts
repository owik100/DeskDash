/**
 * The pictures of the reminders, the timer and the stopwatch, drawn for DeskDash: flat, in their own colors on a 24 x 24 field, so they look the
 * same on light and dark cards. Only shapes here, no React: components/picture.tsx draws them.
 */
export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  /** Width of the stroke. */
  width?: number;
}

const FACE = '#3a1a14';
const LEAF = '#4f9d5d';

const line = (d: string, stroke: string, width: number): Shape => ({ d, stroke, width });
const dot = (x: number, y: number, r: number, fill: string): Shape => ({ d: `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`, fill });

/** Two eyes, open or closed, around a point, and a smile under it. */
function face(x: number, y: number, resting: boolean, apart = 2.9): Shape[] {
  const eyes = resting
    ? [line(`M${x - apart - 1.2} ${y}q1.2 1.2 2.4 0M${x + apart - 1.2} ${y}q1.2 1.2 2.4 0`, FACE, 1.1)]
    : [dot(x - apart, y, 1.1, FACE), dot(x + apart, y, 1.1, FACE)];
  const smile = Math.min(1.8, apart * 0.7);
  return [...eyes, line(`M${x - smile} ${y + 2.5}q${smile} 1.7 ${2 * smile} 0`, FACE, 1.1)];
}

const GLASS_TOP = 3;
const GLASS_BOTTOM = 20.6;

/** The water in the glass up to a part of it; the sides of the glass lean in towards the bottom. */
function water(part: number): Shape[] {
  if (part <= 0) return [];
  const y = GLASS_BOTTOM - Math.min(1, part) * (GLASS_BOTTOM - GLASS_TOP - 2);
  const side = 6.4 + ((y - GLASS_TOP) / (GLASS_BOTTOM - GLASS_TOP)) * 1.5;
  const x = Math.round(side * 100) / 100;
  const top = Math.round(y * 100) / 100;
  return [{ d: `M${x} ${top}H${24 - x}L16.1 ${GLASS_BOTTOM}H7.9Z`, fill: '#45a3cf' }];
}

type Draw = (resting: boolean, part: number) => Shape[];

const DRAW = {
  glass: (resting, part) => [
    { d: 'M4.6 2H19.4L17.6 20.4A1.8 1.8 0 0 1 15.8 22H8.2A1.8 1.8 0 0 1 6.4 20.4Z', fill: '#c4d8e2' },
    ...water(part),
    ...face(12, 11.5, resting),
  ],
  stretch: () => [
    line('M12 9.6L6 4.6M12 9.6L18 4.6M12 9.6V15M12 15L8 21.4M12 15L16 21.4', '#7a6cc4', 2.8),
    dot(12, 5, 2.8, '#e5a552'),
  ],
  eyes: resting =>
    resting
      ? [line('M3 11Q12 18.5 21 11M6 14.4L4.6 16.6M12 15.6V18.2M18 14.4L19.4 16.6', '#5d8f7a', 1.8)]
      : [
          { d: 'M2 12Q12 2.6 22 12Q12 21.4 2 12Z', fill: '#f3f1ea', stroke: '#7d8794', width: 1.3 },
          dot(12, 12, 4, '#4c9c7f'),
          dot(12, 12, 1.9, FACE),
          dot(13.4, 10.6, 0.8, '#f3f1ea'),
        ],
  walk: () => [
    { d: 'M2.6 7.6C4.8 9 7.4 8.4 9 6.4L14.2 11.8C16.6 13.6 21.4 12.8 21.6 17H2.6Z', fill: '#e07b3f' },
    { d: 'M2.6 17H21.6V18.2A1.4 1.4 0 0 1 20.2 19.6H4A1.4 1.4 0 0 1 2.6 18.2Z', fill: '#c9cdd3' },
    line('M10 10.6L11.8 8.8M12.2 12.8L14 11.4', '#f6e6d8', 1.2),
  ],
  coffee: resting => [
    line('M8 5.6Q6.8 4.4 8 3.2T8 1.4M13 5.6Q11.8 4.4 13 3.2T13 1.4', '#a7adb6', 1.3),
    line('M17 10.4H18.4A2.6 2.6 0 0 1 18.4 15.8H16.6', '#b06f48', 1.9),
    { d: 'M3.6 8H17.4V16A5 5 0 0 1 12.4 21H8.6A5 5 0 0 1 3.6 16Z', fill: '#b06f48' },
    ...face(10.5, 13, resting),
  ],
  fruit: resting => [
    line('M12 7Q12 4.4 13.4 2.6', '#7a5230', 1.6),
    { d: 'M13 5.2Q14.6 1.8 18.6 2.4Q17.6 6 13 5.2Z', fill: LEAF },
    { d: 'M12 7.2C15.6 4.8 21 6.8 21 12.6C21 17.6 17.6 22 14.8 22C13.6 22 13.2 21.4 12 21.4S10.4 22 9.2 22C6.4 22 3 17.6 3 12.6C3 6.8 8.4 4.8 12 7.2Z', fill: '#9bb84a' },
    ...face(12, 13.2, resting),
  ],
  pill: () => [
    line('M7.2 16.8L16.8 7.2', '#ded9cc', 8.4),
    { d: 'M9.03 9.03L4.23 13.83A4.2 4.2 0 0 0 10.17 19.77L14.97 14.97Z', fill: '#d95a66' },
    line('M14.4 6.4L16.4 4.9', '#f8f6ef', 1.2),
  ],
  plant: resting => [
    line('M12 13V6.6', LEAF, 1.6),
    { d: 'M12 9.6C7.4 10.2 4.8 7.6 4.6 3.6C9 3.4 11.8 5.4 12 9.6Z', fill: LEAF },
    { d: 'M12 8C12 4.4 14.6 2 19 2.2C19 6.2 16.4 8.6 12 8Z', fill: '#6bb56c' },
    { d: 'M5 11.6H19V13.6L17.2 21A1.4 1.4 0 0 1 15.8 22H8.2A1.4 1.4 0 0 1 6.8 21L5 13.6Z', fill: '#c9704b' },
    ...face(12, 16, resting, 2.6),
  ],
  heart: resting => [
    { d: 'M12 21.4C6.4 17.6 2 13.8 2 8.8C2 5.4 4.4 3 7.4 3C9.4 3 11 4 12 5.6C13 4 14.6 3 16.6 3C19.6 3 22 5.4 22 8.8C22 13.8 17.6 17.6 12 21.4Z', fill: '#d9607e' },
    ...face(12, 10.4, resting),
  ],
  bell: resting => [
    dot(12, 20.4, 2.1, '#b98324'),
    line('M12 4V2.6', '#dda836', 2.2),
    { d: 'M12 3.4C16.4 3.4 18.6 6.6 18.6 10.6C18.6 14.6 19.6 16 21 17.4C21.4 18 21 18.8 20.2 18.8H3.8C3 18.8 2.6 18 3 17.4C4.4 16 5.4 14.6 5.4 10.6C5.4 6.6 7.6 3.4 12 3.4Z', fill: '#e6b440' },
    ...face(12, 11.4, resting),
  ],
} satisfies Record<string, Draw>;

export type PictureName = keyof typeof DRAW;

/** The choices in the editor. */
export const Pictures: readonly { value: PictureName; label: string }[] = [
  { value: 'bell', label: 'Bell' },
  { value: 'glass', label: 'Glass of water' },
  { value: 'stretch', label: 'Stretching' },
  { value: 'walk', label: 'Shoe' },
  { value: 'eyes', label: 'Eye' },
  { value: 'coffee', label: 'Cup' },
  { value: 'fruit', label: 'Apple' },
  { value: 'pill', label: 'Pill' },
  { value: 'plant', label: 'Plant' },
  { value: 'heart', label: 'Heart' },
];

/** The shapes from back to front. `resting`: eyes closed; `part`: how full the glass is, 0 to 1. A name not known: the bell. */
export function pictureShapes(name: string, resting = false, part = 0.6): Shape[] {
  return (Object.hasOwn(DRAW, name) ? DRAW[name as PictureName] : DRAW.bell)(resting, part);
}

// The timer's hourglass and the stopwatch: things without a face (user's decision 2026-12-22)

const NECK = 12;
const BULB = 7.4;
const round = (n: number) => Math.round(n * 100) / 100;

/** Half the width of the glass so far from its neck (0) to its end (BULB). */
const halfWidth = (away: number) => 1 + 5.2 * Math.sin((Math.min(BULB, away) / BULB) * (Math.PI / 2)) ** 1.3;

/** The outline of a part of the glass between two heights, a little inside of it by `inset`. */
function glassPart(from: number, to: number, inset: number): string {
  const steps = 10;
  const rows = Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
  const half = (y: number) => Math.max(0.3, halfWidth(Math.abs(y - NECK)) - inset);
  const right = rows.map(y => `${round(12 + half(y))} ${round(y)}`);
  const left = [...rows].reverse().map(y => `${round(12 - half(y))} ${round(y)}`);
  return `M${[...right, ...left].join('L')}Z`;
}

const SAND = '#e3ad4b';

/** The sand left on top is `part` of it all (1 to 0), the rest is at the bottom. `running`: it falls. */
export function hourglassShapes(part: number, running: boolean): Shape[] {
  const left = Math.min(1, Math.max(0, part));
  // A bulb is wide at its end and narrow at the neck, so the height goes with a root of the amount.
  const top = 6 * left ** 0.7;
  const bottom = 6 * (1 - left) ** 1.4;
  return [
    { d: glassPart(NECK - BULB, NECK + BULB, 0), fill: '#c4d8e2' },
    ...(top > 0.2 ? [{ d: glassPart(NECK - top, NECK, 0.8), fill: SAND }] : []),
    ...(bottom > 0.2 ? [{ d: glassPart(NECK + BULB - bottom, NECK + BULB, 0.8), fill: SAND }] : []),
    ...(running && left > 0 ? [line(`M12 ${NECK}V${NECK + BULB - 0.6}`, SAND, 0.9)] : []),
    line('M5.4 3.4H18.6M5.4 20.6H18.6', '#a5683f', 2.4),
  ];
}

/** The stopwatch: its hand goes round once a minute. */
export function stopwatchShapes(ms: number): Shape[] {
  const angle = ((ms % 60_000) / 60_000) * 2 * Math.PI;
  const at = (r: number) => `${round(12 + r * Math.sin(angle))} ${round(13.4 - r * Math.cos(angle))}`;
  return [
    line('M12 5V2.4M9.8 2H14.2M18.6 6.8L20 5.4', '#8b93a0', 2),
    dot(12, 13.4, 9, '#4f9f92'),
    dot(12, 13.4, 7, '#f3f1ea'),
    line('M12 7.6V8.6M12 18.2V19.2M6.2 13.4H7.2M16.8 13.4H17.8', '#8b93a0', 1),
    line(`M12 13.4L${at(5.6)}`, '#d9553f', 1.6),
    dot(12, 13.4, 1.3, '#d9553f'),
  ];
}
