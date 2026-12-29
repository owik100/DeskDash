import type { Dashboard, DashboardWidget } from './protocol/types';
import type { CoveredPart } from './covered-bottom';

// No React here: tested under Node (grid-layout.test.ts).

export interface PlacedWidget {
  widget: DashboardWidget;
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
}

export interface GridLayout {
  placed: PlacedWidget[];
  /** Widgets left out: no free cell was left for them on the screen. */
  hidden: DashboardWidget[];
}

export interface DashboardGrid {
  columns: number;
  rows: number;
  /** Shown turned sideways ("phone-landscape"). */
  landscape: boolean;
}

/** The grids of the profiles the app knows, as on the server (DashboardProfiles). */
const PROFILES: Record<string, DashboardGrid> = {
  'phone-portrait': { columns: 4, rows: 8, landscape: false },
  'phone-landscape': { columns: 8, rows: 4, landscape: true },
};

/**
 * The grid a dashboard divides the screen into. The server fills in columns and rows; the profile's are only a
 * fallback for a server that does not send them yet.
 */
export function dashboardGrid(dashboard: Pick<Dashboard, 'profile' | 'columns' | 'rows'>): DashboardGrid {
  const profile = PROFILES[dashboard.profile] ?? PROFILES['phone-portrait'];
  const valid = (n: number | undefined) => typeof n === 'number' && Number.isInteger(n) && n > 0;
  return {
    columns: valid(dashboard.columns) ? dashboard.columns : profile.columns,
    rows: valid(dashboard.rows) ? dashboard.rows : profile.rows,
    landscape: profile.landscape,
  };
}

/**
 * Places a page's widgets on a grid of `columns` × `rows` that fills one screen. A widget with a position stays there
 * (the server checked that they fit and do not overlap); one without takes the next free cell, row by row, in the
 * order of the page. A position that does not fit anyway is treated as no position. The page does not scroll, so a
 * widget that finds no free cell is left out (in `hidden`).
 */
export function layoutGrid(widgets: readonly DashboardWidget[], columns: number, rows: number): GridLayout {
  const taken = new Set<string>();
  const cell = (row: number, column: number) => `${row}:${column}`;
  const free = (row: number, column: number, rowSpan: number, columnSpan: number) => {
    if (row < 0 || column < 0 || rowSpan < 1 || columnSpan < 1) return false;
    if (column + columnSpan > columns || row + rowSpan > rows) return false;
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = column; c < column + columnSpan; c++) {
        if (taken.has(cell(r, c))) return false;
      }
    }
    return true;
  };
  const take = (row: number, column: number, rowSpan: number, columnSpan: number) => {
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = column; c < column + columnSpan; c++) taken.add(cell(r, c));
    }
  };
  const findFree = (rowSpan: number, columnSpan: number) => {
    for (let row = 0; row + rowSpan <= rows; row++) {
      for (let column = 0; column + columnSpan <= columns; column++) {
        if (free(row, column, rowSpan, columnSpan)) return { row, column };
      }
    }
    return undefined;
  };

  const placed = new Map<DashboardWidget, PlacedWidget>();

  for (const widget of widgets) {
    const p = widget.position;
    if (p && free(p.row, p.column, p.rowSpan, p.columnSpan)) {
      take(p.row, p.column, p.rowSpan, p.columnSpan);
      placed.set(widget, { widget, row: p.row, column: p.column, rowSpan: p.rowSpan, columnSpan: p.columnSpan });
    }
  }

  const hidden: DashboardWidget[] = [];
  for (const widget of widgets) {
    if (placed.has(widget)) continue;
    // Its own size if it still fits somewhere, else a single cell.
    const sizes = [
      [Math.min(widget.position?.rowSpan ?? 1, rows), Math.min(widget.position?.columnSpan ?? 1, columns)],
      [1, 1],
    ];
    for (const [rowSpan, columnSpan] of sizes) {
      const at = findFree(rowSpan, columnSpan);
      if (at) {
        take(at.row, at.column, rowSpan, columnSpan);
        placed.set(widget, { widget, row: at.row, column: at.column, rowSpan, columnSpan });
        break;
      }
    }
    if (!placed.has(widget)) hidden.push(widget);
  }

  return { placed: widgets.flatMap(widget => placed.get(widget) ?? []), hidden };
}

export interface CellBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PageCells {
  cellWidth: number;
  rowHeight: number;
  /** Where the cells from this one, so many rows high and columns wide, are on the page (px, not rounded). */
  box: (row: number, column: number, rowSpan: number, columnSpan: number) => CellBox;
}

/**
 * The cells of a page of this size. With a covered part at the bottom all the rows get lower, so the grid ends above it
 * and the widgets stay in line; what stands in the last row beside the covered places reaches down to the bottom.
 */
export function pageCells({
  width,
  height,
  columns,
  rows,
  gap,
  covered,
}: {
  width: number;
  height: number;
  columns: number;
  rows: number;
  gap: number;
  covered?: CoveredPart;
}): PageCells {
  const cellWidth = (width - (columns - 1) * gap) / columns;
  const rowHeight = (height - (covered?.height ?? 0) - (rows - 1) * gap) / rows;
  return {
    cellWidth,
    rowHeight,
    box: (row, column, rowSpan, columnSpan) => {
      const left = column * (cellWidth + gap);
      const across = columnSpan * cellWidth + (columnSpan - 1) * gap;
      const beside = covered?.places.every(place => place.right <= left || place.left >= left + across);
      const reach = covered && beside && row + rowSpan === rows ? covered.height : 0;
      return { left, top: row * (rowHeight + gap), width: across, height: rowSpan * rowHeight + (rowSpan - 1) * gap + reach };
    },
  };
}
