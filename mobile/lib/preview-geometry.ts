/**
 * The size of the phone preview in the panel's editor (web/admin/src/editor/PhonePreview.tsx): a Xiaomi Mi 9T
 * (1080 × 2340, 393 × 852 points) in both profiles, with the cell sizes the app lays out on it (portrait 86.25 × 91,
 * landscape 96.5 × 75.25 px). Shared with the tests, so the preview shows the same parts of a widget (title, volume,
 * cover on top or at the left) as the phone. Plain values with relative imports: node --test reads this file too.
 */

import { SCREEN_WIDTH, coveredHeight, coveredPart, type CoveredOptions, type CoveredPart } from './covered-bottom.ts';
import { pageCells } from './grid-layout.ts';
import type { Dashboard } from './protocol/types';

export const PREVIEW_PADDING = 12;
export const PREVIEW_GAP = 8;
/** Above the grid: the bar with the pages and the mini widgets (its min-height and its margin in the editor's CSS). */
export const PREVIEW_HEAD = 30 + 10;

/** What of the dashboard changes the room of its grid. */
export type PreviewOptions = CoveredOptions & Pick<Dashboard, 'hideTopBar'>;

/** The height of the bar over the grid: none when the dashboard hides it. */
export function previewHead({ hideTopBar }: PreviewOptions): number {
  return hideTopBar ? 0 : PREVIEW_HEAD;
}

export const PREVIEW_SCREEN = {
  portrait: { width: SCREEN_WIDTH.portrait, cellRatio: 91 / 86.25 },
  landscape: { width: SCREEN_WIDTH.landscape, cellRatio: 75.25 / 96.5 },
} as const;

export interface PreviewGrid {
  /** The outer width of the preview screen (without the editor's phone border). */
  screenWidth: number;
  /** The grid's width and height, with the covered part. */
  width: number;
  height: number;
  cellWidth: number;
  rowHeight: number;
  /** The covered part over the grid; undefined when there is none. */
  covered: CoveredPart | undefined;
}

/** The covered part of the preview's grid of this height (the editor and, in its frame, the app: app/embed.tsx). */
export function previewCovered(options: PreviewOptions, grid: { columns: number; landscape: boolean }, height: number): CoveredPart | undefined {
  return coveredPart(options, grid, coveredHeight(options.coveredBottom, previewHead(options) + height + 2 * PREVIEW_PADDING));
}

/**
 * The grid of a dashboard in the editor's phone frame, in px, for its profile and grid. With a covered bottom the
 * phone stays as high and the rows get lower, as in the app; without the top bar they get its room.
 */
export function previewGrid(landscape: boolean, columns: number, rows: number, options: PreviewOptions = {}): PreviewGrid {
  const screen = landscape ? PREVIEW_SCREEN.landscape : PREVIEW_SCREEN.portrait;
  const width = screen.width - 2 * PREVIEW_PADDING;
  const cellWidth = (width - (columns - 1) * PREVIEW_GAP) / columns;
  const height = rows * cellWidth * screen.cellRatio + (rows - 1) * PREVIEW_GAP + PREVIEW_HEAD - previewHead(options);
  const covered = previewCovered(options, { columns, landscape }, height);
  return {
    screenWidth: screen.width,
    width,
    height,
    cellWidth,
    rowHeight: pageCells({ width, height, columns, rows, gap: PREVIEW_GAP, covered }).rowHeight,
    covered,
  };
}
