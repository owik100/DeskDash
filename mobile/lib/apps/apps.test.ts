import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { lineOf } from '../rates/rate-card.ts';
import { APP_GAP, BESIDE_GAP, MAX_WIDGET_APPS, MIN_CELL, NAME_GAP, appIconUri, appsCard, appsOf, letterOf, readApps, rowsOf, tileColor } from './apps.ts';

const list = [
  { id: 'a', name: 'OBS Studio', kind: 'app', icon: '1f', running: true },
  { id: 'b', name: 'example.com', kind: 'web', icon: null, running: false },
];

describe('the list of the PC', () => {
  test('is read with what it says, and broken items are left out', () => {
    assert.deepEqual(readApps(list), [
      { id: 'a', name: 'OBS Studio', web: false, icon: '1f', running: true },
      { id: 'b', name: 'example.com', web: true, icon: null, running: false },
    ]);
    assert.deepEqual(readApps([null, 'x', { id: 1, name: 'x' }, { id: 'c' }]), []);
    assert.equal(readApps(undefined), null);
    assert.equal(readApps(null), null);
    assert.equal(readApps({}), null);
  });

  test('a widget shows its own in its order, without those taken off the list', () => {
    const all = readApps(list)!;
    assert.deepEqual(appsOf(all, ['b', 'gone', 'a']).map(app => app.id), ['b', 'a']);
    assert.deepEqual(appsOf(all, []), []);
  });

  test('an icon comes from the server; without one a letter stands for it in a color of its own', () => {
    assert.equal(appIconUri('https://192.168.0.10:5268/', '1f'), 'https://192.168.0.10:5268/api/apps/icon/1f');
    assert.equal(appIconUri('https://192.168.0.10:5268', null), undefined);
    assert.deepEqual(['obs', 'Żabka', '  7-Zip', '…', ''].map(letterOf), ['O', 'Ż', '7', '?', '?']);
    assert.equal(tileColor('1f0a22b3c4d5'), tileColor('1f0a22b3c4d5'));
    assert.ok(new Set(['a1', 'b2', 'c3', 'd4', 'e5', 'f6'].map(tileColor)).size > 2);
  });
});

/** The room in the cards of a phone, small to big, by cells (lib of the card: 85 × 65 px with its padding). */
const ROOMS = { '1x1': [69, 49], '2x1': [154, 49], '4x1': [324, 49], '1x2': [69, 114], '2x2': [142, 102], '4x2': [312, 102], '4x3': [312, 167] } as const;
const at = (size: keyof typeof ROOMS, count: number, names = true) => appsCard({ width: ROOMS[size][0], height: ROOMS[size][1] }, count, names);

describe('the card', () => {
  test('one app: its icon over the name, beside it on a low wide card', () => {
    assert.equal(at('1x1', 1).name, 'under');
    assert.equal(at('2x1', 1).name, 'beside');
    assert.equal(at('2x2', 1).name, 'under');
    assert.equal(at('1x1', 1, false).name, 'none');
    assert.ok(at('1x1', 1, false).icon > at('1x1', 1).icon);
  });

  test('several: a grid, with names while they can be read', () => {
    assert.deepEqual([at('2x2', 4).columns, at('2x2', 4).rows, at('2x2', 4).name], [2, 2, 'under']);
    assert.deepEqual([at('2x2', 6).columns, at('2x2', 6).rows, at('2x2', 6).name], [3, 2, 'none']);
    assert.deepEqual([at('4x3', 8).shown, at('4x3', 8).name], [8, 'under']);
    assert.equal(at('1x1', 5).shown, 1, 'the first on a card with room for one');
    assert.equal(at('4x3', 40).shown, MAX_WIDGET_APPS);
  });

  test('everything fits its place, and the places fit the card', () => {
    for (let width = 40; width <= 700; width += 7) {
      for (let height = 24; height <= 420; height += 7) {
        for (let count = 1; count <= MAX_WIDGET_APPS; count++) {
          for (const names of [true, false]) {
            const card = appsCard({ width, height }, count, names);
            const what = `${width}x${height}, ${count}: ${JSON.stringify(card)}`;
            assert.ok(card.columns * card.rows >= card.shown && card.shown >= 1, what);
            assert.ok(card.columns * card.cellWidth + (card.columns - 1) * APP_GAP <= width, what);
            assert.ok(card.rows * card.cellHeight + (card.rows - 1) * APP_GAP <= height, what);
            if (card.columns > 1) assert.ok(card.cellWidth >= MIN_CELL, what);
            if (card.rows > 1) assert.ok(card.cellHeight >= MIN_CELL, what);
            assert.ok(card.icon <= card.cellWidth && card.icon <= card.cellHeight, what);
            if (card.name === 'under') assert.ok(card.icon + NAME_GAP + lineOf(card.font) <= card.cellHeight, what);
            if (card.name === 'beside') assert.ok(card.cellWidth - card.icon - BESIDE_GAP >= 72, what);
            if (!names) assert.equal(card.name, 'none');
          }
        }
      }
    }
  });

  test('a bigger card never loses an app, nor the names while it shows the same apps', () => {
    for (let width = 40; width <= 500; width += 10) {
      for (let height = 24; height <= 300; height += 10) {
        for (let count = 1; count <= MAX_WIDGET_APPS; count++) {
          const small = appsCard({ width, height }, count, true);
          for (const [w, h] of [[width + 10, height], [width, height + 10]]) {
            const big = appsCard({ width: w, height: h }, count, true);
            const what = `${width}x${height} to ${w}x${h}, ${count}`;
            assert.ok(big.shown >= small.shown, what);
            if (big.shown === small.shown && small.name !== 'none') assert.notEqual(big.name, 'none', what);
          }
        }
      }
    }
  });

  test('the apps in rows, the last one shorter', () => {
    assert.deepEqual(rowsOf([1, 2, 3, 4, 5], { shown: 5, columns: 2 }), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(rowsOf([1, 2, 3, 4, 5], { shown: 4, columns: 4 }), [[1, 2, 3, 4]]);
    assert.deepEqual(rowsOf([], { shown: 0, columns: 1 }), []);
  });
});
