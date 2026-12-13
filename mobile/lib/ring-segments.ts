/**
 * How many segments of a segmented ring are lit for a value: the nearest whole number, but at least one for any
 * value above zero (a reading of 2 % still shows) and all of them only at the top (99 % keeps the last one dark).
 */
export function litSegments(fraction: number | null, count: number): number {
  if (fraction === null || !Number.isFinite(fraction) || count <= 0 || fraction <= 0) return 0;
  if (fraction >= 1) return count;
  return Math.min(count - 1, Math.max(1, Math.round(fraction * count)));
}
