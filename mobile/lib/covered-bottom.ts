/**
 * The part of the screen that something covers at the bottom, e.g. the edge of a stand or its feet
 * (Dashboard.coveredBottom, coveredFrom, coveredTo, coveredAlso). Plain values with relative imports: the panel and node --test read this file too.
 */

import type { CoveredPlace, Dashboard } from './protocol/types';

export type CoveredOptions = Pick<Dashboard, 'coveredBottom' | 'coveredFrom' | 'coveredTo' | 'coveredAlso'>;

/** The covered part of a page's grid: how high from the grid's bottom (px), and which columns it covers. */
export interface CoveredPart {
  height: number;
  columns: boolean[];
}

/** The screen the columns are looked for on, in points: the one of the editor's preview (preview-geometry.ts). */
export const SCREEN_WIDTH = { portrait: 393, landscape: 852 } as const;
const MARGIN = 12;
const GAP = 8;
/** A place this little over a column (px) does not cover it. */
const TOUCH = 1;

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
 * The covered part of a grid; `height` is what it takes of it. Undefined when it takes nothing: a narrow foot at the edge
 * of the screen can be all beside the grid. The columns are looked for on one screen, not on the device's own: a place
 * that ends at the edge of a column would cover it on one device and not on another, or not in the editor.
 */
export function coveredPart(
  options: CoveredOptions,
  { columns, landscape }: { columns: number; landscape: boolean },
  height: number,
): CoveredPart | undefined {
  if (height <= 0) return undefined;
  const screen = landscape ? SCREEN_WIDTH.landscape : SCREEN_WIDTH.portrait;
  const cell = (screen - 2 * MARGIN - (columns - 1) * GAP) / columns;
  const places = coveredPlaces(options);
  const covered = Array.from({ length: columns }, (_, column) => {
    const left = MARGIN + column * (cell + GAP);
    return places.some(({ from, to }) => (to / 100) * screen > left + TOUCH && (from / 100) * screen < left + cell - TOUCH);
  });
  return covered.includes(true) ? { height, columns: covered } : undefined;
}
