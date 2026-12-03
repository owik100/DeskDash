/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutGrid } from './grid-layout.ts';
import type { DashboardWidget, WidgetPosition } from './protocol/types';

function widget(id: string, position?: Partial<WidgetPosition> & { row: number; column: number }): DashboardWidget {
  return {
    id,
    kind: 'value',
    bind: {},
    position: position && { rowSpan: 1, columnSpan: 1, ...position },
  };
}

const cells = (columns: number, ...widgets: DashboardWidget[]) =>
  layoutGrid(widgets, columns).placed.map(p => `${p.widget.id}@${p.row},${p.column}`);

test('widgets with a position stay where they are', () => {
  const { placed, rows } = layoutGrid(
    [widget('a', { row: 0, column: 1 }), widget('b', { row: 2, column: 0, columnSpan: 2 })],
    2,
  );

  assert.deepEqual(
    placed.map(p => [p.widget.id, p.row, p.column, p.rowSpan, p.columnSpan]),
    [
      ['a', 0, 1, 1, 1],
      ['b', 2, 0, 1, 2],
    ],
  );
  assert.equal(rows, 3);
});

test('widgets without a position fill free cells row by row, in page order', () => {
  assert.deepEqual(cells(2, widget('a'), widget('b'), widget('c')), ['a@0,0', 'b@0,1', 'c@1,0']);
});

test('free cells are found around placed widgets', () => {
  assert.deepEqual(cells(2, widget('x'), widget('placed', { row: 0, column: 0 }), widget('y')), [
    'x@0,1',
    'placed@0,0',
    'y@1,0',
  ]);
});

test('a position that does not fit (fewer columns) is treated as none', () => {
  assert.deepEqual(cells(1, widget('a', { row: 0, column: 1 }), widget('b', { row: 0, column: 0 })), [
    'a@1,0',
    'b@0,0',
  ]);
});

test('an empty page has no rows', () => {
  assert.deepEqual(layoutGrid([], 2), { placed: [], rows: 0 });
});
