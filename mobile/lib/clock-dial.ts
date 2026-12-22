/**
 * The analog faces of the clock widget: how big the dial is, where the date goes, and where the hands and marks point.
 * No React here: tested under Node (clock-dial.test.ts); drawn by components/charts/clock-dial.tsx.
 */
import { fitLine, lineSizeIn, type WallTime } from './clock-text.ts';

/** How the clock looks, for the editor; the value is kept in the dashboard. */
export const ClockFaces = [
  { value: 'digital', label: 'Digital' },
  { value: 'numbers', label: 'Analog: numbers' },
  { value: 'bars', label: 'Analog: bars' },
  { value: 'minimal', label: 'Analog: minimal' },
  { value: 'rings', label: 'Rings: hours and minutes' },
] as const;

export type ClockFace = (typeof ClockFaces)[number]['value'];
export type DialFace = Exclude<ClockFace, 'digital'>;

export interface DialLayout {
  /** Diameter. */
  size: number;
  /** The date or the city; undefined: none, or no room. */
  line: string | undefined;
  lineSize: number;
  /** The line is at the right of the dial, not under it. */
  beside: boolean;
}

const MAX_DIAL = 320;
/** Between the dial and the line. */
export const DIAL_GAP = { under: 4, beside: 14 };
/** The line under the dial shows only when the dial stays at least this big. */
const MIN_DIAL_WITH_LINE = 48;
/** The line goes beside the dial when that makes the dial this much bigger than with the line under it. */
const BESIDE_FROM = 1.25;

/** The dial as big as the room allows, with the line under it, or beside it on a wide card. */
export function dialLayout(room: { width: number; height: number }, lines: readonly string[]): DialLayout {
  const lineSize = lineSizeIn(room);
  const full = Math.max(10, Math.floor(Math.min(room.width, room.height, MAX_DIAL)));
  if (lines.length === 0) return { size: full, line: undefined, lineSize, beside: false };

  const under = Math.floor(Math.min(room.width, room.height - Math.ceil(lineSize * 1.4) - DIAL_GAP.under, MAX_DIAL));
  const right = fitLine(lines, room.width - full - DIAL_GAP.beside, lineSize);
  if (right !== undefined && full >= under * BESIDE_FROM) return { size: full, line: right, lineSize, beside: true };
  if (under < MIN_DIAL_WITH_LINE) return { size: full, line: undefined, lineSize, beside: false };
  return { size: under, line: fitLine(lines, room.width, lineSize) ?? lines[lines.length - 1], lineSize, beside: false };
}

/** Where the hands point, in degrees clockwise from 12; the minute hand creeps only when there is a second hand. */
export function handAngles(time: WallTime, seconds: boolean): { hour: number; minute: number; second: number } {
  return {
    hour: (time.hours % 12) * 30 + time.minutes / 2,
    minute: time.minutes * 6 + (seconds ? time.seconds / 10 : 0),
    second: time.seconds * 6,
  };
}

/** The point at this angle (clockwise from 12) and distance from the middle of a dial. */
export function dialPoint(center: number, radius: number, angle: number): { x: number; y: number } {
  const radians = (angle * Math.PI) / 180;
  return { x: center + radius * Math.sin(radians), y: center - radius * Math.cos(radians) };
}

/** The numbers on a dial of this size: all twelve, or on a small one the four that fit. */
export function dialNumbers(size: number): number[] {
  return size < 100 ? [12, 3, 6, 9] : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
}
