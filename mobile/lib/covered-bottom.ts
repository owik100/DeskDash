/**
 * The part of the screen that something covers at the bottom, e.g. the edge of a stand or its feet
 * (Dashboard.coveredBottom, coveredFrom, coveredTo, coveredAlso). Plain values with relative imports: the panel and node --test read this file too.
 */

import type { CoveredPlace, Dashboard } from './protocol/types';

export type CoveredOptions = Pick<Dashboard, 'coveredBottom' | 'coveredFrom' | 'coveredTo' | 'coveredAlso'>;

/** The covered part over the grid of a page, in px: how high from the grid's bottom, and the places from its left. */
export interface CoveredPart {
  height: number;
  places: { left: number; right: number }[];
}

/**
 * The most that can be covered, in percent of the screen's height; as the server's DashboardRules.MaxCoveredBottom.
 * With more, the widgets one row high have no room for their content on a phone on its side.
 */
export const MAX_COVERED_BOTTOM = 20;
/** The most covered places; as the server's DashboardRules.MaxCoveredAlso and the first one. */
export const MAX_COVERED_PLACES = 4;

/** The height covered at the bottom of a screen this high; 0 for a dashboard that says nothing (or no number). */
export function coveredHeight(percent: number | undefined, screenHeight: number): number {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 0;
  return Math.round((Math.min(MAX_COVERED_BOTTOM, Math.max(0, percent)) / 100) * screenHeight);
}

/** Where the bottom is covered, in percent of the width: the whole width when nothing says where, or nothing that makes sense. */
export function coveredPlaces({ coveredFrom, coveredTo, coveredAlso }: CoveredOptions): CoveredPlace[] {
  const places = [{ from: coveredFrom ?? 0, to: coveredTo ?? 100 }, ...(coveredAlso ?? [])];
  const good = places.filter(({ from, to }) => from >= 0 && to <= 100 && from < to);
  return good.length > 0 ? good : [{ from: 0, to: 100 }];
}

/**
 * The covered part over a grid this wide that starts `left` px from the left edge of a screen `screenWidth` wide;
 * `height` is what it takes of the grid. Undefined when it takes nothing: a narrow foot at the edge of the screen can be
 * all beside the grid.
 */
export function coveredPart(
  options: CoveredOptions,
  screenWidth: number,
  grid: { left: number; width: number },
  height: number,
): CoveredPart | undefined {
  if (height <= 0) return undefined;
  const places = coveredPlaces(options)
    .map(({ from, to }) => ({ left: (from / 100) * screenWidth - grid.left, right: (to / 100) * screenWidth - grid.left }))
    .filter(({ left, right }) => right > 0 && left < grid.width);
  return places.length > 0 ? { height, places } : undefined;
}
