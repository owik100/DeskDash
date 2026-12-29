import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MAX_COVERED_BOTTOM, coveredHeight, coveredPart, coveredPlaces } from './covered-bottom.ts';
import { pageCells } from './grid-layout.ts';
import { previewGrid } from './preview-geometry.ts';

describe('coveredHeight', () => {
  test('percent of the height, kept in the range', () => {
    assert.equal(coveredHeight(10, 852), 85);
    assert.equal(coveredHeight(90, 1000), MAX_COVERED_BOTTOM * 10);
    assert.equal(coveredHeight(-5, 1000), 0);
  });

  test('nothing for a dashboard without it', () => {
    assert.equal(coveredHeight(undefined, 852), 0);
    assert.equal(coveredHeight('10' as never, 852), 0);
  });
});

describe('from where to where', () => {
  test('the whole width when left out or senseless', () => {
    assert.deepEqual(coveredPlaces({}), [{ from: 0, to: 100 }]);
    assert.deepEqual(coveredPlaces({ coveredFrom: 30 }), [{ from: 30, to: 100 }]);
    assert.deepEqual(coveredPlaces({ coveredFrom: 70, coveredTo: 30 }), [{ from: 0, to: 100 }]);
    assert.deepEqual(coveredPlaces({ coveredTo: 3, coveredAlso: [{ from: 97, to: 100 }] }), [{ from: 0, to: 3 }, { from: 97, to: 100 }]);
  });

  test('in px of the grid, which starts at the padding', () => {
    const grid = { left: 12, width: 376 };
    assert.deepEqual(coveredPart({ coveredFrom: 25, coveredTo: 75 }, 400, grid, 40), { height: 40, places: [{ left: 88, right: 288 }] });
    assert.equal(coveredPart({ coveredFrom: 25 }, 400, grid, 0), undefined);
  });

  test('feet beside the grid take nothing of it; one that reaches it counts alone', () => {
    const grid = { left: 12, width: 376 };
    assert.equal(coveredPart({ coveredTo: 3, coveredAlso: [{ from: 97, to: 100 }] }, 400, grid, 40), undefined);
    assert.deepEqual(coveredPart({ coveredTo: 10, coveredAlso: [{ from: 97, to: 100 }] }, 400, grid, 40)?.places, [{ left: -12, right: 28 }]);
  });
});

describe('the cells of a page with a covered part', () => {
  // 4 × 8 cells of 90 × 90 px with nothing covered.
  const page = { width: 384, height: 776, columns: 4, rows: 8, gap: 8 };
  const covered = { height: 80, places: [{ left: 100, right: 280 }] }; // the two columns in the middle
  const cells = pageCells({ ...page, covered });

  test('all rows are lower, and the last one ends above the covered part', () => {
    assert.equal(pageCells(page).rowHeight, 90);
    assert.equal(cells.rowHeight, 80);
    for (const [column, span] of [[1, 1], [2, 1], [1, 2], [0, 4], [0, 2], [2, 2]]) {
      const box = cells.box(7, column, 1, span);
      assert.equal(box.top + box.height, page.height - covered.height, `column ${column}, ${span} wide`);
    }
  });

  test('beside it, what stands in the last row reaches the bottom; higher up nothing changes', () => {
    for (const column of [0, 3]) {
      for (const [row, span] of [[7, 1], [5, 3]]) {
        const box = cells.box(row, column, span, 1);
        assert.equal(box.top + box.height, page.height);
      }
      assert.equal(cells.box(6, column, 1, 1).height, cells.rowHeight);
    }
  });

  test('between two feet it reaches the bottom, over either of them not', () => {
    const feet = pageCells({ ...page, covered: { height: 80, places: [{ left: -12, right: 28 }, { left: 356, right: 396 }] } });
    const bottom = (column: number, span: number) => {
      const box = feet.box(7, column, 1, span);
      return box.top + box.height;
    };
    for (const [column, span] of [[1, 1], [2, 1], [1, 2]]) assert.equal(bottom(column, span), page.height);
    for (const [column, span] of [[0, 1], [3, 1], [0, 2], [2, 2], [0, 4]]) assert.equal(bottom(column, span), page.height - 80);
  });

  test('a little over a column is enough to cover it', () => {
    const box = pageCells({ ...page, covered: { height: 80, places: [{ left: 85, right: 280 }] } }).box(7, 0, 1, 1);
    assert.equal(box.top + box.height, page.height - covered.height);
  });
});

describe('the preview with a covered bottom', () => {
  // What the app has on a Mi 9T: the screen without the covered part, its padding (2 × 12) and the bar (34 + 10).
  const cell = (screen: number, rows: number, percent: number) =>
    (screen - coveredHeight(percent, screen) - 24 - 44 - (rows - 1) * 8) / rows;

  test('has the rows of the phone', () => {
    for (const percent of [0, 5, 10, 15, 20]) {
      const upright = previewGrid(false, 4, 8, { coveredBottom: percent });
      const onSide = previewGrid(true, 8, 4, { coveredBottom: percent });
      assert.ok(Math.abs(upright.rowHeight - cell(852, 8, percent)) <= 1, `portrait ${percent}: ${upright.rowHeight}`);
      assert.ok(Math.abs(onSide.rowHeight - cell(393, 4, percent)) <= 1, `landscape ${percent}: ${onSide.rowHeight}`);
    }
  });

  test('keeps the size of the phone and the width of the cells', () => {
    for (const [landscape, columns, rows] of [[false, 4, 8], [true, 8, 4]] as const) {
      const whole = previewGrid(landscape, columns, rows);
      const less = previewGrid(landscape, columns, rows, { coveredBottom: 15 });
      assert.equal(whole.covered, undefined);
      assert.ok(less.covered!.height > 0 && less.rowHeight < whole.rowHeight);
      assert.equal(less.height, whole.height);
      assert.equal(less.cellWidth, whole.cellWidth);
    }
  });

  test('leaves a card one row high at least 38 px inside, without a title, at the most', () => {
    // 2 × 8: the padding of a small card (widgets/widget-card.tsx). The layouts of the widgets are tested from there.
    for (const [landscape, columns, rows] of [[false, 4, 8], [true, 8, 4]] as const) {
      const inside = previewGrid(landscape, columns, rows, { coveredBottom: MAX_COVERED_BOTTOM }).rowHeight - 16;
      assert.ok(inside >= 38, `${landscape ? 'landscape' : 'portrait'}: ${inside}`);
    }
  });
});
