/**
 * The pictures of the weather, drawn for DeskDash like those of the reminders (lib/timers/pictures.ts): flat, in their
 * own colors on a 24 x 24 field, the same on light and dark cards. Only shapes here: components/picture.tsx draws them.
 */
import type { Shape } from '../timers/pictures.ts';

/**
 * How a part of the picture moves when the widget lets it: rays that turn or glow, clouds and fog that drift, drops and
 * flakes that fall, a flash of lightning (components/moving-sky.tsx).
 */
export type Motion = 'turn' | 'glow' | 'drift' | 'fall' | 'snow' | 'flash';

export interface SkyShape extends Shape {
  motion?: Motion;
}

/** What the sky looks like; the first four and the showers have a sun by day and a moon by night. */
export type Sky = 'clear' | 'mostly' | 'partly' | 'showers' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'sleet' | 'snow' | 'storm';

const SUN = '#e9b23c';
const MOON = '#d3b96a';
const CLOUD = '#b3bfca';
const DARK_CLOUD = '#8493a2';
const RAIN = '#45a3cf';
const SNOW = '#7fb6d6';
const FOG = '#9aa5b0';

const round = (n: number) => Math.round(n * 100) / 100;
const moving = (motion: Motion, shape: Shape): SkyShape => ({ ...shape, motion });
const line = (d: string, stroke: string, width: number): Shape => ({ d, stroke, width });

function disc(x: number, y: number, r: number, fill: string): Shape {
  return { d: `M${round(x - r)} ${y}A${r} ${r} 0 1 0 ${round(x + r)} ${y}A${r} ${r} 0 1 0 ${round(x - r)} ${y}Z`, fill };
}

/**
 * The sun with its eight rays; `r`: of the disc, the rays go on to twice of it. `behind`: rays a cloud covers, by
 * number from the right one clockwise: left out, as their ends would stick out of it.
 */
function sun(x: number, y: number, r: number, behind: readonly number[] = []): SkyShape[] {
  const at = (angle: number, away: number) => `${round(x + away * Math.cos(angle))} ${round(y + away * Math.sin(angle))}`;
  const angles = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => !behind.includes(i)).map(i => (i * Math.PI) / 4);
  const rays = angles.map(a => `M${at(a, r * 1.5)}L${at(a, r * 1.9)}`);
  // Only all eight can turn: a gap would turn with them.
  return [disc(x, y, r, SUN), moving(behind.length > 0 ? 'glow' : 'turn', line(rays.join(''), SUN, round(r * 0.38)))];
}

/** A crescent open to the upper right, `r` its outer radius. */
function moon(x: number, y: number, r: number): Shape[] {
  const [ax, ay] = [round(x + r * 0.18), round(y - r * 0.98)];
  const [bx, by] = [round(x + r * 0.98), round(y + r * 0.18)];
  return [{ d: `M${ax} ${ay}A${r} ${r} 0 1 0 ${bx} ${by}A${round(r * 0.8)} ${round(r * 0.8)} 0 0 1 ${ax} ${ay}Z`, fill: MOON }];
}

/** A cloud with a flat bottom, 19 wide and 12.5 high at scale 1, from its left bottom corner. */
function cloud(x: number, y: number, scale: number, fill: string): SkyShape {
  const p = (dx: number, dy: number) => `${round(x + dx * scale)} ${round(y - dy * scale)}`;
  const a = (r: number, dx: number, dy: number) => `A${round(r * scale)} ${round(r * scale)} 0 0 1 ${p(dx, dy)}`;
  return { motion: 'drift', d: `M${p(4.2, 0)}${a(4.2, 3.6, 8.35)}${a(5.6, 14.2, 7.9)}${a(4, 15, 0)}Z`, fill };
}

/** Slanted drops under a cloud, each from its top. */
const drops = (tops: readonly [number, number][], length: number, width: number) =>
  moving('fall', line(tops.map(([x, y]) => `M${x} ${y}l${round(-length * 0.35)} ${length}`).join(''), RAIN, width));

function flake(x: number, y: number, r: number): string {
  return [0, 1, 2]
    .map(i => (i * Math.PI) / 3 + Math.PI / 6)
    .map(a => `M${round(x - r * Math.cos(a))} ${round(y - r * Math.sin(a))}L${round(x + r * Math.cos(a))} ${round(y + r * Math.sin(a))}`)
    .join('');
}

const flakes = (centers: readonly [number, number][], r: number) =>
  moving('snow', line(centers.map(([x, y]) => flake(x, y, r)).join(''), SNOW, 1.1));

/** The cloud all that falls comes from. */
const high = (fill: string) => cloud(2.6, 15, 1, fill);

const DRAW: Record<Sky, (day: boolean) => SkyShape[]> = {
  clear: day => (day ? sun(12, 12, 5.4) : moon(12, 12, 8.6)),
  mostly: day => [...(day ? sun(11, 10.6, 4.7, [1, 2]) : moon(10.6, 10.4, 7.4)), cloud(10.6, 21.4, 0.62, CLOUD)],
  partly: day => [...(day ? sun(15.4, 8.4, 3.7, [2, 3]) : moon(15.8, 7.8, 5.4)), cloud(1.6, 20.6, 0.92, CLOUD)],
  showers: day => [
    ...(day ? sun(15.8, 7.2, 3.3, [2, 3, 4]) : moon(16.4, 6.8, 4.8)),
    cloud(2, 16.4, 0.88, CLOUD),
    drops([[7.4, 18.4], [11.6, 18.4], [15.8, 18.4]], 3.4, 1.6),
  ],
  overcast: () => [cloud(7.4, 15.4, 0.8, DARK_CLOUD), cloud(1.6, 20, 0.92, CLOUD)],
  fog: () => [high(CLOUD), moving('drift', line('M4.4 18H17.4M7 21.2H20', FOG, 1.7))],
  drizzle: () => [high(CLOUD), drops([[8, 17.4], [12.6, 19.4], [17, 17.4]], 1.7, 1.6)],
  rain: () => [high(DARK_CLOUD), drops([[7.6, 17.2], [12.4, 17.2], [17.2, 17.2]], 4.6, 1.7)],
  sleet: () => [high(DARK_CLOUD), drops([[7.6, 17.2], [17.2, 17.2]], 4.4, 1.7), flakes([[11.8, 19.6]], 2)],
  snow: () => [high(CLOUD), flakes([[6.6, 18.8], [12, 20.6], [17.4, 18.8]], 1.9)],
  storm: () => [
    drops([[6.8, 17], [18.4, 17]], 4.2, 1.6),
    high(DARK_CLOUD),
    { d: 'M12.6 12.4L8.6 18.2H11.4L10.2 22.8L15.6 16.6H12.6L14.6 12.4Z', fill: SUN, motion: 'flash' },
  ],
};

export const Skies = Object.keys(DRAW) as Sky[];

/** The shapes from back to front. */
export function skyShapes(sky: Sky, day: boolean): SkyShape[] {
  return DRAW[sky](day);
}

/** The shapes in layers from back to front, those next to each other that move alike in one: each layer moves as one picture. */
export function skyLayers(sky: Sky, day: boolean): { motion: Motion | undefined; shapes: SkyShape[] }[] {
  const layers: { motion: Motion | undefined; shapes: SkyShape[] }[] = [];
  for (const shape of skyShapes(sky, day)) {
    const last = layers.at(-1);
    if (last && last.motion === shape.motion) last.shapes.push(shape);
    else layers.push({ motion: shape.motion, shapes: [shape] });
  }
  return layers;
}
