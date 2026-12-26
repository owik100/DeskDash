import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { lineOf } from '../rates/rate-card.ts';
import type { JsonValue } from '../protocol/types';
import { ROW_GAP, SWITCH_GAP, TOP_GAP, ageText, feedCard, feedKeysOf, hasSwitch, linesOf, nextWithNews, readFeed, type Feed, type FeedCard } from './feed.ts';

const NOW = Date.UTC(2026, 11, 24, 15);
const HOUR = 3_600_000;
const both = { source: true, age: true };

const TITLES = [
  'US and China agree to extend trade truce by six months',
  "Nasa shares image of 'Christmas Tree' star cluster on holiday eve",
  'Rust 1.101.0',
  'Trzy akcje TOPR w Tatrach tuż przed Wigilią. Ratownicy apelują',
  'Zginął w wybuchu samochodu pod Teheranem. Śledztwo łączy go z tajnymi programami Iranu',
];
const news: Feed = {
  title: 'BBC News',
  items: Array.from({ length: 30 }, (_, i) => ({ title: TITLES[i % TITLES.length], link: `https://example.com/${i}`, at: NOW - i * HOUR })),
};

/** The height the card's parts take. */
function heightOf(card: FeedCard, several = false): number {
  const top = card.top === undefined ? 0 : lineOf(card.small) + (several ? SWITCH_GAP : TOP_GAP);
  const ages = card.look === 'list' && card.ages === 'under' ? card.rows.filter(row => row.age).length * lineOf(card.small) : 0;
  return top + ages + card.rows.reduce((sum, row) => sum + row.lines * lineOf(card.font), 0) + (card.rows.length - 1) * ROW_GAP;
}

describe('readFeed', () => {
  test('takes the items with a headline, and only links to the web', () => {
    const value: JsonValue = {
      at: 1,
      title: 'News',
      items: [
        { title: 'One', link: 'https://example.com/1', at: 1000 },
        { title: 'Two', link: 'javascript:alert(1)', at: null },
        { title: '', link: null, at: 5 },
        null,
        { title: 'Three' },
      ],
    };
    assert.deepEqual(readFeed(value), {
      title: 'News',
      items: [
        { title: 'One', link: 'https://example.com/1', at: 1_000_000 },
        { title: 'Two', link: null, at: null },
        { title: 'Three', link: null, at: null },
      ],
    });
  });

  test('is null for anything else', () => {
    const values: (JsonValue | undefined)[] = [undefined, null, 5, 'x', [], {}, { items: 'x' }];
    for (const value of values) assert.equal(readFeed(value), null);
    assert.deepEqual(readFeed({ items: [] }), { title: '', items: [] });
  });
});

test('ages are short, and a feed ahead of the clock is new', () => {
  const ages = [-HOUR, 30_000, 5 * 60_000, 59.9 * 60_000, HOUR, 23.9 * HOUR, 24 * HOUR, 40 * 24 * HOUR, 800 * 24 * HOUR].map(age => ageText(NOW - age, NOW));
  assert.deepEqual(ages, ['now', 'now', '5 min', '59 min', '1 h', '23 h', '1 d', '40 d', '2 y']);
  assert.equal(ageText(null, NOW), '');
});

test('lines break between words, and a word longer than a line goes on', () => {
  assert.equal(linesOf('one', 10, 100), 1);
  assert.equal(linesOf('aaaaaaaaaa bbbbbbbbbb', 10, 100), 2, 'two words of 59 px');
  assert.equal(linesOf('a'.repeat(40), 10, 100), 3);
  assert.equal(linesOf('hi ' + 'a'.repeat(40), 10, 100), 4);
  assert.equal(linesOf('Snow expected in the hills by the weekend', 13, 273), 1);
  assert.equal(linesOf('東京で新しい駅が開業', 13, 100), 2, 'wide letters');
});

test('the feeds of a widget in their order, each once, and the next one with news', () => {
  assert.deepEqual(feedKeysOf({ value: 'a', feed3: 'c', feed2: 'b', other: 'x' }), ['a', 'b', 'c']);
  assert.deepEqual(feedKeysOf({ value: 'a', feed2: 'a' }), ['a']);
  assert.deepEqual(feedKeysOf({}), []);
  assert.equal(nextWithNews([true, true, true], 2), 0);
  assert.equal(nextWithNews([true, false, true], 0), 2, 'past one without news');
  assert.equal(nextWithNews([true, false, false], 0), 0);
  assert.equal(nextWithNews([], 0), 0);
});

describe('feedCard', () => {
  // The insides of real cards: 1x1, 2x1, 4x1, 2x2, 2x3, 4x2, 4x3, 4x8, and a wide one on a phone turned sideways.
  const rooms = [[62, 58], [146, 58], [320, 58], [146, 140], [146, 226], [320, 140], [320, 226], [320, 640], [560, 120]].map(([width, height]) => ({ width, height }));

  test('nothing goes past the card, with or without the name and the ages', () => {
    for (const room of rooms) {
      for (const options of [both, { source: false, age: true }, { source: true, age: false }, { source: false, age: false }]) {
        for (let from = 0; from < TITLES.length; from++) {
          const card = feedCard(room, { ...news, items: news.items.slice(from) }, options, NOW);
          assert.ok(card.rows.length > 0, `${room.width}x${room.height}: no headline`);
          assert.ok(heightOf(card) <= room.height, `${room.width}x${room.height}: ${heightOf(card)} px`);
          assert.equal(card.rows[0].item, news.items[from], 'the newest is first');
        }
      }
    }
  });

  test('a low card has the newest headline, a bigger one a list', () => {
    assert.deepEqual(rooms.map(room => feedCard(room, news, both, NOW).look), ['one', 'one', 'one', 'one', 'list', 'list', 'list', 'list', 'list']);
    const strip = feedCard({ width: 320, height: 58 }, news, both, NOW);
    assert.equal(strip.top, 'BBC News · now');
    assert.ok(strip.font >= 15, `${strip.font} px`);
    const tall = feedCard({ width: 320, height: 640 }, news, both, NOW);
    assert.ok(tall.rows.length >= 12, `${tall.rows.length} rows`);
    assert.deepEqual([tall.top, tall.ages, tall.rows[2].age], ['BBC News', 'beside', '2 h']);
    assert.equal(feedCard({ width: 146, height: 226 }, news, both, NOW).ages, 'under');
  });

  test('with several feeds the line that switches them is there or not by the size of the card, whatever the news', () => {
    assert.deepEqual(rooms.map(hasSwitch), [false, true, true, true, true, true, true, true, true]);
    for (const room of [...rooms, { width: 62, height: 140 }, { width: 146, height: 40 }, { width: 100, height: 90 }]) {
      for (const source of [true, false]) {
        for (let from = 0; from < TITLES.length; from++) {
          const card = feedCard(room, { ...news, items: news.items.slice(from) }, { source, age: true, several: true }, NOW);
          assert.equal(card.top !== undefined, hasSwitch(room), `${room.width}x${room.height}`);
          assert.ok(heightOf(card, true) <= room.height, `${room.width}x${room.height}: ${heightOf(card, true)} px`);
        }
      }
    }
    assert.equal(feedCard({ width: 320, height: 226 }, news, { source: false, age: true, several: true }, NOW).top, '');
  });

  test('the headline of a small card is whole before the name has its line', () => {
    const card = feedCard({ width: 146, height: 58 }, news, both, NOW);
    assert.equal(card.top, undefined);
    assert.equal(card.rows[0].lines, linesOf(TITLES[0], card.font, 146));
    assert.equal(feedCard({ width: 146, height: 58 }, { ...news, items: news.items.slice(2) }, both, NOW).top, 'BBC News · 2 h');
  });

  test('without ages the headlines have the whole width', () => {
    assert.equal(feedCard({ width: 320, height: 226 }, news, { source: true, age: false }, NOW).ageWidth, 0);
    const undated = { ...news, items: news.items.map(item => ({ ...item, at: null })) };
    assert.equal(feedCard({ width: 320, height: 226 }, undated, both, NOW).ageWidth, 0);
  });

  test('a feed with one item shows it big, an empty one nothing', () => {
    assert.equal(feedCard({ width: 320, height: 226 }, { ...news, items: news.items.slice(0, 1) }, both, NOW).look, 'one');
    assert.deepEqual(feedCard({ width: 320, height: 226 }, { ...news, items: [] }, both, NOW).rows, []);
  });
});

test('a bigger card never loses the list a smaller one has', () => {
  for (const several of [false, true]) {
    for (const options of [both, { source: true, age: false }, { source: false, age: true }]) {
      const had = new Set<string>();
      for (let width = 50; width <= 820; width += 7) {
        for (let height = 40; height <= 400; height += 5) {
          // The smallest cards have no line to switch several feeds; the first with it gives the room of a headline for it.
          if (several && !hasSwitch({ width, height })) continue;
          const list = feedCard({ width, height }, news, { ...options, several }, NOW).look === 'list';
          assert.ok(list || !(had.has(`${width - 7}x${height}`) || had.has(`${width}x${height - 5}`)), `${width}x${height}, ${several}, ${JSON.stringify(options)}`);
          if (list) had.add(`${width}x${height}`);
        }
      }
    }
  }
});
