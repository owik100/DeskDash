import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BAR_GAP, LIMIT_GAP, TEXT_GAP, limitsCard, lineOf, type BarsCard, type NestedCard, type RingsCard, type Room } from './limits-card.ts';

/** The room inside a card of so many cells of 85 × 65 px (widgets/widget-card.tsx cardInner). */
function inside(columns: number, rows: number, titled: boolean): Room {
  const [width, height] = [columns * 85 - 8, rows * 65 - 8];
  const compact = Math.min(width, height) < 120;
  const padding = compact ? 8 : 14;
  return { width: width - 2 * padding, height: height - 2 * padding - (titled ? (compact ? 18 : 24) : 0) };
}

const everyCard = [1, 2, 3, 4].flatMap(columns => [1, 2, 3, 4, 6].flatMap(rows => [true, false].map(titled => ({ columns, rows, titled }))));

const lineWidth = (card: BarsCard, limit: string) => {
  const name = card.name === 'used' ? `${limit} used` : limit;
  const left = { reset: 'reset 23h 59m', short: '23h 59m', none: '' }[card.left];
  return (name.length + left.length) * card.text * 0.6 + 4 * card.percent * 0.6 + TEXT_GAP * (left ? 2 : 1);
};

function fitsNested(card: NestedCard, room: Room, left: boolean, count: number, limit: string, name: string) {
  const ring = card.sizes[0];
  const innermost = card.sizes[card.sizes.length - 1];
  assert.ok(card.sizes.length === count && ring >= 60 && innermost - 2 * card.stroke >= 14, name);
  if (card.legend === 'inside') {
    assert.ok(ring <= Math.min(room.width, room.height), name);
    const hole = innermost - 2 * card.stroke;
    assert.ok(Math.hypot(`${limit} 100%`.length * card.percent * 0.6, count * lineOf(card.percent)) <= hole + 1, name);
  } else if (card.legend === 'beside') {
    assert.ok(ring + card.gap + card.width <= room.width && ring <= room.height, name);
    const lines = lineOf(card.percent) + (card.left === 'under' ? lineOf(11) : 0);
    assert.ok(count * lines + (count - 1) * LIMIT_GAP <= room.height, name);
  } else {
    assert.ok(ring + card.gap + count * lineOf(card.text) <= room.height && Math.max(ring, card.width) <= room.width, name);
  }
  if (!left) assert.equal(card.left, 'none', name);
}

describe('the card of the limits of a plan', () => {
  it('fits one, two or three limits in on every size, as bars and as rings', () => {
    for (const { columns, rows, titled } of everyCard) {
      const room = inside(columns, rows, titled);
      for (const [look, ...names] of [
        ['bars', '5h', '7d'], ['rings', '5h', '7d'], ['nested', '5h', '7d'],
        ['bars', '7d', '30d'], ['rings', '7d', '30d'], ['nested', '7d', '30d'],
        ['bars', '30d'], ['nested', '30d'], ['bars', 'limit'],
        ['bars', '5h', '7d', '30d'], ['rings', '5h', '7d', '30d'], ['nested', '5h', '7d', '30d'],
      ] as const) {
        const longest = names[names.length - 1];
        for (const left of [true, false]) {
          const card = limitsCard(room, look, left, names);
          const name = `${columns}x${rows} ${titled ? 'titled ' : ''}${look} ${names} ${JSON.stringify(card)}`;
          if (card.as === 'nested') {
            fitsNested(card, room, left, names.length, longest, name);
            continue;
          }
          const count = card.as === 'bars' ? card.count : names.length;
          const [across, down] = card.place === 'beside' ? [count, 1] : [1, count];
          assert.ok(across * card.width + (across - 1) * card.gap <= room.width, name);
          if (card.as === 'rings') {
            assert.ok(down * (card.ring + 2 + lineOf(card.text) * (card.left === 'under' ? 2 : 1)) + (down - 1) * card.gap <= room.height, name);
            assert.ok(card.ring <= card.width, name);
          } else {
            assert.ok(lineWidth(card, longest) <= card.width + 1, name);
            const content = lineOf(card.percent) + (card.bar > 0 ? BAR_GAP + card.bar : 0);
            assert.ok(content <= card.height && down * card.height + (down - 1) * card.gap <= room.height, name);
          }
          if (!left) assert.ok(card.left === 'none', name);
        }
      }
    }
  });

  it('says the percentages on the smallest card, and the time left from two columns up', () => {
    const smallest = limitsCard(inside(1, 1, false), 'bars', true) as BarsCard;
    assert.ok(smallest.left === 'none' && smallest.bar === 0 && smallest.percent >= 14, 'big enough to read instead of bars');
    assert.ok((limitsCard(inside(1, 2, true), 'bars', true) as BarsCard).bar > 0);
    for (const titled of [true, false]) {
      const card = limitsCard(inside(2, 2, titled), 'bars', true) as BarsCard;
      assert.notEqual(card.left, 'none');
      assert.ok(card.percent >= 14, `${card.percent}`);
    }
    assert.deepEqual((({ name, left }) => ({ name, left }))(limitsCard(inside(4, 2, true), 'bars', true) as BarsCard), { name: 'used', left: 'reset' });
  });

  it('shows all three limits, but on the lowest cards only as many as can be read', () => {
    const three = ['5h', '7d', '30d'];
    const card = (columns: number, rows: number, titled: boolean, look: 'bars' | 'rings' | 'nested' = 'bars') => limitsCard(inside(columns, rows, titled), look, true, three);
    const count = (columns: number, rows: number, titled: boolean) => (card(columns, rows, titled) as BarsCard).count;
    assert.deepEqual([count(1, 1, true), count(2, 1, true), count(1, 1, false), count(3, 1, true), count(1, 2, true), count(2, 2, true)], [2, 2, 3, 3, 3, 3]);
    const usual = card(2, 2, true) as BarsCard;
    assert.ok(usual.bar > 0 && usual.percent >= 12 && usual.left !== 'none', JSON.stringify(usual));
    assert.deepEqual([card(2, 2, true, 'nested').as, card(2, 2, false, 'nested').as, card(4, 2, true, 'rings').as], ['nested', 'nested', 'rings']);
    assert.equal(card(2, 2, true, 'rings').as, 'bars', 'three rings side by side need three columns');
  });

  it('puts them side by side on a wide, low card', () => {
    const place = (columns: number, rows: number, look: 'bars' | 'rings') => (limitsCard(inside(columns, rows, false), look, true) as BarsCard | RingsCard).place;
    assert.deepEqual([place(4, 1, 'bars'), place(4, 2, 'rings'), place(1, 4, 'rings')], ['beside', 'beside', 'stacked']);
  });

  it('puts one ring in another, with the texts where they leave the rings the most room', () => {
    const legend = (columns: number, rows: number) => {
      const card = limitsCard(inside(columns, rows, false), 'nested', true);
      return card.as === 'nested' ? card.legend : card.as;
    };
    assert.deepEqual([legend(4, 2), legend(2, 2), legend(2, 3)], ['beside', 'inside', 'under']);
    assert.notEqual(legend(1, 1), 'inside');
    assert.equal(limitsCard(inside(2, 2, false), 'nested', true, ['30d']).as, 'rings', 'one limit has no ring to put in it');
  });

  it('shows bars where rings would be too small', () => {
    assert.equal(limitsCard(inside(1, 1, false), 'rings', true).as, 'bars');
    assert.equal(limitsCard(inside(2, 2, true), 'rings', true).as, 'rings');
    assert.deepEqual([limitsCard(inside(2, 2, false), 'rings', true).left, limitsCard(inside(4, 2, false), 'rings', true).left], ['under', 'after']);
  });
});
