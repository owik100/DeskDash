/**
 * Widgets changing places: what happens when one is dropped where there is no room for it, on another one. Sizes stay as
 * they are. Tested with node --test.
 */

/** A widget's place in cells, as the grid component has it: x is the column, y the row. */
export interface Place {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Spot {
  x: number;
  y: number;
}

const overlap = (a: Place, b: Place) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether the middle of one is in the other: how far over another widget it has to be dragged to change places with it. */
const covers = (a: Place, b: Place) => {
  const [x, y] = [b.x + b.w / 2, b.y + b.h / 2];
  return a.x < x && x < a.x + a.w && a.y < y && y < a.y + a.h;
};

const distance = (a: Place, b: Place) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);

/** Where something of this size can stand along the edges of a box, from its top left corner. */
function corners(box: Omit<Place, 'i'>, w: number, h: number): Spot[] {
  const xs = [...new Set([box.x, box.x + box.w - w])];
  const ys = [...new Set([box.y, box.y + box.h - h])];
  return ys.flatMap(y => xs.map(x => ({ x, y })));
}

/**
 * The new places of the dragged widget and of those it changes places with; undefined when it has room where it is, when
 * it is not over another one far enough, and when they do not fit in each other's place.
 *
 * @param places every widget of the page, the dragged one where it was before
 * @param at where it is dragged to, in cells, not rounded
 */
export function swapFor(places: readonly Place[], id: string, at: Spot, grid: { columns: number; rows: number }): Place[] | undefined {
  const dragged = places.find(p => p.i === id);
  if (!dragged) return undefined;
  const others = places.filter(p => p.i !== id);
  const dropped = { ...dragged, x: Math.round(at.x), y: Math.round(at.y) };
  if (!others.some(p => overlap(p, dropped))) return undefined;

  const held = { ...dragged, ...at };
  const target = others.filter(p => covers(p, held) || covers(held, p)).sort((a, b) => distance(a, held) - distance(b, held))[0];
  if (!target) return undefined;
  // A narrow widget on a wide one: then those beside the narrow one go with it.
  return exchange(places, dragged, target, grid, dropped) ?? exchange(places, target, dragged, grid);
}

/**
 * Puts one widget in the place of another: as near to where it was dropped as it can be, there or along the edges of the
 * other's place. All it covers there go, side by side as they are, to the place it left.
 */
function exchange(places: readonly Place[], moving: Place, target: Place, grid: { columns: number; rows: number }, dropped?: Spot): Place[] | undefined {
  const inside = (p: Place) => p.x >= 0 && p.y >= 0 && p.x + p.w <= grid.columns && p.y + p.h <= grid.rows;
  const found: { places: Place[]; off: number }[] = [];
  for (const spot of [...(dropped ? [dropped] : []), ...corners(target, moving.w, moving.h)]) {
    const moved = { ...moving, x: spot.x, y: spot.y };
    if (!inside(moved)) continue;
    const out = places.filter(p => p.i !== moving.i && overlap(p, moved));
    if (!out.some(p => p.i === target.i)) continue;
    const stay = places.filter(p => p.i !== moving.i && !out.includes(p));
    const [left, top] = [Math.min(...out.map(p => p.x)), Math.min(...out.map(p => p.y))];
    const width = Math.max(...out.map(p => p.x + p.w)) - left;
    const height = Math.max(...out.map(p => p.y + p.h)) - top;
    for (const to of corners(moving, width, height)) {
      const gone = out.map(p => ({ ...p, x: p.x - left + to.x, y: p.y - top + to.y }));
      if (gone.every(p => inside(p) && !overlap(p, moved) && !stay.some(s => overlap(s, p)))) {
        found.push({ places: [moved, ...gone], off: dropped ? Math.hypot(moved.x - dropped.x, moved.y - dropped.y) : 0 });
        break;
      }
    }
  }
  // Sorting keeps the order of equal ones: the first is the nearest to the top left corner.
  return found.sort((a, b) => a.off - b.off || a.places.length - b.places.length)[0]?.places;
}
