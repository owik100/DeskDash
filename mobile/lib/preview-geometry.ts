/**
 * The size of the phone preview in the panel's editor (web/admin/src/editor/PhonePreview.tsx): a typical large phone
 * (412 × 915 points) in both profiles, with the same cell sizes as the app lays out on it (large portrait 91 × 89.5,
 * large landscape 98 × 74 px). Shared with the tests, so the preview shows the same parts of a widget (title, volume,
 * progress) as the phone. Plain values with relative imports: node --test reads this file too.
 */

export const PREVIEW_PADDING = 12;
export const PREVIEW_GAP = 8;

export const PREVIEW_SCREEN = {
  portrait: { width: 412, cellRatio: 89.5 / 91 },
  landscape: { width: 864, cellRatio: 74 / 98 },
} as const;

export interface PreviewGrid {
  /** The outer width of the preview screen (without the editor's phone border). */
  screenWidth: number;
  /** The grid's width and height. */
  width: number;
  height: number;
  cellWidth: number;
  rowHeight: number;
}

/** The grid of a dashboard in the editor's phone frame, in px, for its profile and grid. */
export function previewGrid(landscape: boolean, columns: number, rows: number): PreviewGrid {
  const screen = landscape ? PREVIEW_SCREEN.landscape : PREVIEW_SCREEN.portrait;
  const width = screen.width - 2 * PREVIEW_PADDING;
  const cellWidth = (width - (columns - 1) * PREVIEW_GAP) / columns;
  const rowHeight = cellWidth * screen.cellRatio;
  return {
    screenWidth: screen.width,
    width,
    height: rows * rowHeight + (rows - 1) * PREVIEW_GAP,
    cellWidth,
    rowHeight,
  };
}
