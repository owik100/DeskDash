import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { swapFor, type Place } from './swap.ts';

const GRID = { columns: 4, rows: 7 };

/** A page drawn with letters, a widget per letter; "." is free. The rows below are free too. */
function page(...rows: string[]): Place[] {
  const ids = [...new Set(rows.join('').replaceAll('.', ''))].sort();
  return ids.map(i => {
    const cells = rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === i ? [{ x, y }] : [])));
    const [x, y] = [Math.min(...cells.map(c => c.x)), Math.min(...cells.map(c => c.y))];
    return { i, x, y, w: Math.max(...cells.map(c => c.x)) - x + 1, h: Math.max(...cells.map(c => c.y)) - y + 1 };
  });
}

function draw(places: readonly Place[], rows: number): string[] {
  return Array.from({ length: rows }, (_, y) =>
    Array.from({ length: GRID.columns }, (_, x) => {
      const here = places.filter(p => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
      assert.ok(here.length <= 1, `${here.map(p => p.i).join()} at ${x},${y}`);
      return here[0]?.i ?? '.';
    }).join(''),
  );
}

/** The page after the widget is dropped there; undefined: no change of places. */
function drop(before: string[], id: string, x: number, y: number): string[] | undefined {
  const places = page(...before);
  const moved = swapFor(places, id, { x, y }, GRID);
  return moved && draw(places.map(p => moved.find(m => m.i === p.i) ?? p), before.length);
}

describe('a widget dropped on another one', () => {
  it('of the same size changes places with it, dragged half over it', () => {
    assert.deepEqual(drop(['aabb', 'aabb'], 'a', 1.1, 0), ['bbaa', 'bbaa']);
    assert.deepEqual(drop(['aabb', 'aabb'], 'b', 0.3, 0.2), ['bbaa', 'bbaa']);
    assert.equal(drop(['aabb', 'aabb'], 'a', 0.9, 0), undefined, 'not far enough');
  });

  it('only moves when there is room for it', () => {
    assert.equal(drop(['aa..', 'bb..'], 'a', 2, 0), undefined);
    assert.equal(drop(['aa..', 'bb..'], 'a', 1, 0), undefined, 'over the cells it leaves too');
  });

  it('of another size changes places with it when both fit', () => {
    assert.deepEqual(drop(['abbb'], 'a', 2, 0), ['bbba']);
    assert.deepEqual(drop(['abbb'], 'b', 0.4, 0), ['bbba']);
    assert.deepEqual(drop(['aaab'], 'a', 1, 0), ['baaa']);
    assert.deepEqual(drop(['aabb', 'aabb', 'cc..', '....'], 'c', 2, 0.2), ['aacc', 'aa..', 'bb..', 'bb..']);
  });

  it('wider than it changes places with all it covers, and they stay side by side', () => {
    assert.deepEqual(drop(['aaaa', 'bbcc'], 'a', 0, 1), ['bbcc', 'aaaa']);
    assert.deepEqual(drop(['aaaa', 'bcde'], 'a', 0, 0.9), ['bcde', 'aaaa']);
    assert.deepEqual(drop(['aabc', 'aade'], 'a', 2, 0), ['bcaa', 'deaa']);
  });

  it('wider takes the ones beside the dragged one along', () => {
    assert.deepEqual(drop(['aaaa', 'bbcc'], 'b', 0, 0), ['bbcc', 'aaaa']);
    assert.deepEqual(drop(['aaaa', 'bbcc'], 'c', 2, 0.1), ['bbcc', 'aaaa']);
  });

  it('leaves alone what it does not cover', () => {
    assert.deepEqual(drop(['aabc', 'dd..'], 'd', 0, 0), ['ddbc', 'aa..']);
    assert.deepEqual(drop(['a.bb', '..cc'], 'a', 2, 0), ['bba.', '..cc']);
  });

  it('stays when they do not fit in each other\'s place', () => {
    assert.equal(drop(['ac..', 'dc..', 'bb..', 'eeee'], 'a', 0, 2), undefined);
    assert.equal(drop(['ab', 'cb'], 'nope', 0, 0), undefined);
  });
});

it('on any page nothing overlaps, leaves the grid or changes its size, and the dragged one goes where it was dropped', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
  let swapped = 0;
  for (let run = 0; run < 4000; run++) {
    const places: Place[] = [];
    for (let n = 0; n < 14; n++) {
      const size = { w: 1 + random(4), h: 1 + random(3) };
      const next = { i: String(n), x: random(GRID.columns - size.w + 1), y: random(GRID.rows - size.h + 1), ...size };
      if (places.every(p => next.x >= p.x + p.w || p.x >= next.x + next.w || next.y >= p.y + p.h || p.y >= next.y + next.h)) places.push(next);
    }
    const one = places[random(places.length)];
    const at = { x: (random(1000) / 1000) * (GRID.columns - one.w), y: (random(1000) / 1000) * (GRID.rows - one.h) };
    const moved = swapFor(places, one.i, at, GRID);
    if (!moved) continue;
    swapped++;
    const what = JSON.stringify({ places, id: one.i, at, moved });
    const after = places.map(p => moved.find(m => m.i === p.i) ?? p);
    draw(after, GRID.rows);
    for (const [n, p] of after.entries()) {
      assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= GRID.columns && p.y + p.h <= GRID.rows, what);
      assert.deepEqual([p.w, p.h], [places[n].w, places[n].h], what);
    }
    assert.ok(moved.length >= 2 && moved.some(m => m.i === one.i), what);
    const now = after.find(p => p.i === one.i)!;
    assert.ok(now.x !== one.x || now.y !== one.y, what);
  }
  assert.ok(swapped > 300, `only ${swapped}`);
});
