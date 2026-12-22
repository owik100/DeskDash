import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CARD_GAP, buttonsWidth, lineOf, reminderCard } from './reminder-card.ts';

describe('reminderCard', () => {
  it('fits without a picture too, with all the buttons of a card with one', () => {
    for (let width = 60; width <= 700; width += 7) {
      for (let height = 45; height <= 500; height += 7) {
        const c = reminderCard({ width, height }, false);
        const name = `${width} x ${height}: ${JSON.stringify(c)}`;
        const texts = c.lines * lineOf(c.name) + lineOf(c.detail);
        const down = c.buttons === 'group' ? c.done + CARD_GAP + c.small : c.done;
        assert.equal(c.picture, 0, name);
        assert.ok(texts <= height && down <= height && c.texts >= 40, name);
        if (c.place === 'side') assert.ok(c.texts + CARD_GAP + buttonsWidth(c) <= width, name);
        if (c.place === 'stack') assert.ok(texts + CARD_GAP + down <= height && buttonsWidth(c) <= width, name);
        if (reminderCard({ width, height }).small > 0) assert.ok(c.small > 0, name);
      }
    }
  });

  it('fits in the card whatever its size, with buttons one can hit', () => {
    for (let width = 60; width <= 700; width += 7) {
      for (let height = 45; height <= 500; height += 7) {
        const c = reminderCard({ width, height });
        const name = `${width} x ${height}: ${JSON.stringify(c)}`;
        const texts = c.lines * lineOf(c.name) + lineOf(c.detail);
        const across = buttonsWidth(c);
        const down = c.buttons === 'group' ? c.done + CARD_GAP + c.small : c.done;
        assert.ok(c.picture >= 24, name);
        if (c.place === 'tap') assert.ok(c.picture + texts <= height && c.picture <= width, name);
        if (c.place === 'side') {
          assert.ok(texts <= height && Math.max(c.picture, down) <= height, name);
          assert.ok(c.picture + across + c.texts + 2 * CARD_GAP <= width && c.texts >= 40, name);
        }
        if (c.place === 'stack') {
          assert.ok(Math.max(c.picture, down) + CARD_GAP + texts <= height, name);
          assert.ok(c.picture + CARD_GAP + across <= width, name);
          if (c.reset === 'texts') assert.ok(c.small <= texts && c.texts + CARD_GAP + c.small <= width, name);
        }
        if (c.buttons === 'group') assert.ok(c.done >= 28 && c.small >= 32, name);
        if (c.buttons === 'row' || c.buttons === 'one') assert.ok(c.done >= Math.min(32, height - texts - CARD_GAP), name);
      }
    }
  });

  it('has pause and reset on every card but the small ones', () => {
    const of = (width: number, height: number) => {
      const { buttons, reset } = reminderCard({ width, height });
      return `${buttons} ${reset}`;
    };
    for (const [width, height] of [[150, 110], [150, 183], [243, 110], [243, 86], [336, 110], [336, 183]]) {
      assert.equal(of(width, height), 'group none', `${width} x ${height}`);
    }
    assert.equal(of(150, 86), 'row texts');
    assert.equal(of(348, 49), 'row row');
    assert.equal(of(162, 49), 'one none');
    assert.equal(of(69, 49), 'none none');
  });

  /** How many buttons there are. */
  const count = (width: number, height: number) => {
    const c = reminderCard({ width, height });
    return c.buttons === 'none' ? 0 : c.buttons === 'one' ? 1 : c.buttons === 'row' && c.reset === 'none' ? 2 : 3;
  };

  it('has all three buttons on a 3 x 1 and a 3 x 2 card of a narrow phone as of a wide one', () => {
    for (let width = 226; width <= 330; width++) {
      for (const height of [40, 49, 56, 64, 72, 90, 110, 130]) assert.equal(count(width, height), 3, `${width} x ${height}`);
    }
  });

  it('never has fewer buttons on a bigger card', () => {
    for (let width = 60; width <= 400; width += 3) {
      for (let height = 40; height <= 300; height += 3) {
        const here = count(width, height);
        assert.ok(count(width + 3, height) >= here, `wider than ${width} x ${height}`);
        assert.ok(count(width, height + 3) >= here, `taller than ${width} x ${height}`);
      }
    }
  });

  it('puts everything in a row on a low card, and only the picture and a line on the smallest', () => {
    assert.equal(reminderCard({ width: 162, height: 49 }).place, 'side');
    assert.equal(reminderCard({ width: 150, height: 110 }).place, 'stack');
    assert.equal(reminderCard({ width: 69, height: 49 }).place, 'tap');
  });
});
