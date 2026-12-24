import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFeed } from '../feeds/feed.ts';
import { isFeedKey } from '../protocol/widget-kinds.ts';
import { DEMO_FEEDS, demoFeed } from './demo-feeds.ts';

const T = Date.UTC(2026, 11, 24, 15) / 1000;

test('every demo feed has news, the newest first, and none from the future', () => {
  for (const { key, name, headlines } of DEMO_FEEDS) {
    assert.ok(isFeedKey(key), key);
    const { title, items } = readFeed(demoFeed(key, T))!;
    assert.equal(title, name);
    assert.deepEqual([...items.map(i => i.title)].sort(), [...headlines].sort(), 'each headline once');
    assert.ok(items[0].at! <= T * 1000);
    for (let i = 1; i < items.length; i++) assert.ok(items[i].at! < items[i - 1].at!);
    assert.ok(items.every(i => i.link === null), 'made up: nothing to open');
  }
  assert.equal(demoFeed('feed.1f0a22b3c4d5.items', T), undefined);
});

test('the next headline comes on top of the others', () => {
  const { key, every } = DEMO_FEEDS[0];
  const [now, next] = [T, T + every * 60].map(t => readFeed(demoFeed(key, t))!.items);
  assert.deepEqual(next.slice(1), now.slice(0, -1));
});
