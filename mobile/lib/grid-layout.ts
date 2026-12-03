import type { DashboardWidget } from './protocol/types';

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
  /** Rows the page needs. */
  rows: number;
}

/**
 * Places a page's widgets on a grid of `columns` columns. A widget with a position stays there (the server checked
 * that they fit and do not overlap); one without takes the next free cell, row by row, in the order of the page.
 * A position that does not fit anyway (other columns on another profile) is treated as no position.
 */
export function layoutGrid(widgets: readonly DashboardWidget[], columns: number): GridLayout {
  const taken = new Set<string>();
  const cell = (row: number, column: number) => `${row}:${column}`;
  const free = (row: number, column: number, rowSpan: number, columnSpan: number) => {
    if (column + columnSpan > columns) return false;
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

  const placed = new Map<DashboardWidget, PlacedWidget>();

  for (const widget of widgets) {
    const p = widget.position;
    if (p && free(p.row, p.column, p.rowSpan, p.columnSpan)) {
      take(p.row, p.column, p.rowSpan, p.columnSpan);
      placed.set(widget, { widget, row: p.row, column: p.column, rowSpan: p.rowSpan, columnSpan: p.columnSpan });
    }
  }

  for (const widget of widgets) {
    if (placed.has(widget)) continue;
    const columnSpan = Math.min(widget.position?.columnSpan ?? 1, columns);
    const rowSpan = widget.position?.rowSpan ?? 1;
    for (let row = 0; !placed.has(widget); row++) {
      for (let column = 0; column + columnSpan <= columns; column++) {
        if (free(row, column, rowSpan, columnSpan)) {
          take(row, column, rowSpan, columnSpan);
          placed.set(widget, { widget, row, column, rowSpan, columnSpan });
          break;
        }
      }
    }
  }

  const list = widgets.map(widget => placed.get(widget)!);
  const rows = list.reduce((max, p) => Math.max(max, p.row + p.rowSpan), 0);
  return { placed: list, rows };
}
