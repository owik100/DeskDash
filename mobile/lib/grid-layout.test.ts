/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dashboardGrid, layoutGrid } from './grid-layout.ts';
import type { DashboardWidget, WidgetPosition } from './protocol/types';

function widget(id: string, position?: Partial<WidgetPosition> & { row: number; column: number }): DashboardWidget {
  return {
    id,
    kind: 'value',
    bind: {},
    position: position && { rowSpan: 1, columnSpan: 1, ...position },
  };
}

const cells = (columns: number, rows: number, ...widgets: DashboardWidget[]) =>
  layoutGrid(widgets, columns, rows).placed.map(p => `${p.widget.id}@${p.row},${p.column}`);

test('widgets with a position stay where they are', () => {
  const { placed, hidden } = layoutGrid(
    [widget('a', { row: 0, column: 1 }), widget('b', { row: 2, column: 0, columnSpan: 2, rowSpan: 2 })],
    2,
    4,
  );

  assert.deepEqual(
    placed.map(p => [p.widget.id, p.row, p.column, p.rowSpan, p.columnSpan]),
    [
      ['a', 0, 1, 1, 1],
      ['b', 2, 0, 2, 2],
    ],
  );
  assert.deepEqual(hidden, []);
});

test('widgets without a position fill free cells row by row, in page order', () => {
  assert.deepEqual(cells(2, 2, widget('a'), widget('b'), widget('c')), ['a@0,0', 'b@0,1', 'c@1,0']);
});

test('free cells are found around placed widgets', () => {
  assert.deepEqual(cells(2, 2, widget('x'), widget('placed', { row: 0, column: 0 }), widget('y')), [
    'x@0,1',
    'placed@0,0',
    'y@1,0',
  ]);
});

test('a position outside the grid is treated as none', () => {
  assert.deepEqual(cells(1, 2, widget('a', { row: 0, column: 1 }), widget('b', { row: 0, column: 0 })), [
    'a@1,0',
    'b@0,0',
  ]);
  assert.deepEqual(cells(2, 2, widget('low', { row: 1, column: 0, rowSpan: 2 })), ['low@0,0']);
});

test('a widget too big for what is left shrinks to one cell', () => {
  const { placed } = layoutGrid(
    [widget('top', { row: 0, column: 0, columnSpan: 2 }), widget('wide', { row: 5, column: 0, columnSpan: 2 })],
    2,
    2,
  );

  assert.deepEqual(
    placed.map(p => [p.widget.id, p.row, p.column, p.rowSpan, p.columnSpan]),
    [
      ['top', 0, 0, 1, 2],
      ['wide', 1, 0, 1, 2],
    ],
  );
});

test('the page does not scroll: widgets with no free cell are left out', () => {
  const extra = widget('extra');
  const { placed, hidden } = layoutGrid([widget('a'), widget('b'), extra], 2, 1);

  assert.deepEqual(
    placed.map(p => p.widget.id),
    ['a', 'b'],
  );
  assert.deepEqual(hidden, [extra]);
});

test('an empty page places nothing', () => {
  assert.deepEqual(layoutGrid([], 4, 8), { placed: [], hidden: [] });
});

test('the grid comes from the dashboard, with the profile as a fallback', () => {
  assert.deepEqual(dashboardGrid({ profile: 'phone-landscape', columns: 8, rows: 4 }), {
    columns: 8,
    rows: 4,
    landscape: true,
  });
  assert.deepEqual(dashboardGrid({ profile: 'phone-portrait', columns: 3, rows: 6 }), {
    columns: 3,
    rows: 6,
    landscape: false,
  });
  // An older server sends no rows.
  assert.deepEqual(dashboardGrid({ profile: 'phone-portrait', columns: 2 } as never), {
    columns: 2,
    rows: 8,
    landscape: false,
  });
  assert.equal(dashboardGrid({ profile: 'esp32-cyd', columns: 4, rows: 3 }).landscape, false);
});
