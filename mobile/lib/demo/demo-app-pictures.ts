import type { Shape } from '../timers/pictures.ts';

/**
 * The icons of the demo's made-up apps, drawn for DeskDash like the pictures of the reminders (lib/timers/pictures.ts):
 * flat, on a 24 x 24 field, the same on light and dark cards. Those of real programs are not ours to show. Only shapes
 * here: components/picture.tsx draws them on the phone, demoAppImage makes a picture of them for the editor's list.
 */
const INK = '#f3ede2';

const line = (d: string, stroke: string, width: number): Shape => ({ d, stroke, width });
const dot = (x: number, y: number, r: number, fill: string): Shape => ({ d: `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`, fill });
const box = (x: number, y: number, w: number, h: number, r: number, fill: string): Shape => ({
  d: `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
  fill,
});

const PICTURES = {
  browser: [dot(12, 12, 10.5, '#2f97c1'), line('M2.8 12H21.2M12 2.8C7.4 7.4 7.4 16.6 12 21.2M12 2.8C16.6 7.4 16.6 16.6 12 21.2', INK, 1.4)],
  music: [box(1.5, 1.5, 21, 21, 5, '#c0566c'), line('M9.8 16.6V7.8L17 6.2V15', INK, 1.7), dot(7.9, 16.6, 2.1, INK), dot(15.1, 15, 2.1, INK)],
  code: [box(1.5, 1.5, 21, 21, 5, '#7a5fb0'), line('M8.6 8L4.9 12L8.6 16M15.4 8L19.1 12L15.4 16M13.2 6.8L10.8 17.2', INK, 1.7)],
  notes: [box(3.5, 1.5, 17, 21, 2.5, '#e3b54a'), { d: 'M3.5 6V4A2.5 2.5 0 0 1 6 1.5H18A2.5 2.5 0 0 1 20.5 4V6Z', fill: '#b98522' }, line('M7 10.4H17M7 14H17M7 17.6H13', '#7a5614', 1.4)],
  files: [
    { d: 'M1.5 6A2 2 0 0 1 3.5 4H9L11.4 6.6H20.5A2 2 0 0 1 22.5 8.6V18A2 2 0 0 1 20.5 20H3.5A2 2 0 0 1 1.5 18Z', fill: '#b8683a' },
    { d: 'M1.5 10.4H22.5V18A2 2 0 0 1 20.5 20H3.5A2 2 0 0 1 1.5 18Z', fill: '#e09a68' },
  ],
  calculator: [
    box(3.5, 1.5, 17, 21, 3, '#8f8a80'),
    box(6.2, 4.2, 11.6, 4.6, 1, '#dfe6d8'),
    ...[7.6, 12, 16.4].flatMap(x => [12.2, 15.8, 19.4].map(y => dot(x, y, 1.25, x > 16 ? '#e07b3f' : INK))),
  ],
  photos: [
    box(1.5, 3, 21, 18, 3, '#9ccbd9'),
    dot(7.4, 8.6, 2.2, '#f0c04d'),
    { d: 'M1.5 18L8.2 12L16.5 21H4.5A3 3 0 0 1 1.5 18Z', fill: '#3f8f64' },
    { d: 'M9.8 21L16.4 11.6L22.5 17.4V18A3 3 0 0 1 19.5 21Z', fill: '#2c6b4a' },
  ],
  page: [
    box(1.5, 3, 21, 18, 3, '#ece7dc'),
    { d: 'M1.5 8V6A3 3 0 0 1 4.5 3H19.5A3 3 0 0 1 22.5 6V8Z', fill: '#0f8f88' },
    dot(4.8, 5.5, 0.9, INK),
    dot(7.7, 5.5, 0.9, INK),
    line('M5.2 12H18.8M5.2 15H18.8M5.2 18H12', '#8f8a80', 1.4),
  ],
} satisfies Record<string, readonly Shape[]>;

export type DemoAppPicture = keyof typeof PICTURES;

/** Before the name of the picture in apps.list: the server's icons have ids without a colon. */
const MARK = 'demo:';

export const demoAppIcon = (picture: DemoAppPicture): string => MARK + picture;

/** What to draw for the icon of an app; undefined for one that comes from a PC, and for none. */
export function demoAppShapes(icon: string | null): readonly Shape[] | undefined {
  const name = icon?.startsWith(MARK) ? icon.slice(MARK.length) : '';
  return Object.hasOwn(PICTURES, name) ? PICTURES[name as DemoAppPicture] : undefined;
}

/** The same as an address of an image, for the simulation's editor. */
export function demoAppImage(picture: DemoAppPicture): string {
  const shapes: readonly Shape[] = PICTURES[picture];
  const paths = shapes.map(({ d, fill = 'none', stroke = 'none', width = 0 }) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`);
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</svg>`)}`;
}
