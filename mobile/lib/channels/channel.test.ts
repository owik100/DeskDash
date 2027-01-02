import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { JsonValue } from '../protocol/types';
import { PART_GAP, SIDE_GAP, lineOf, rateLineOf, widthOf } from '../rates/rate-card.ts';
import { channelCard, serviceText, type ChannelTexts } from './channel-card.ts';
import { channelKeysOf, channelSaid, countText, followersText, followersWord, readChannel, serviceName, statTexts } from './channel.ts';

const VALUE = { at: 1_800_000_000, service: 'youtube', name: 'Example', link: 'https://www.youtube.com/channel/UCx', followers: 123_000, views: 34_567_890, videos: 412 };

describe('a channel', () => {
  it('is read from its value, and anything else is none', () => {
    assert.deepEqual(readChannel(VALUE), { service: 'youtube', name: 'Example', link: VALUE.link, followers: 123_000, views: 34_567_890, videos: 412 });
    assert.deepEqual(readChannel({ service: 'youtube', name: '', followers: null, views: -1 }), { service: 'youtube', name: 'YouTube', link: 'https://www.youtube.com/', followers: null, views: null, videos: null });
    assert.equal(readChannel({ ...VALUE, link: 'javascript:alert(1)' })!.link, 'https://www.youtube.com/');
    assert.equal(readChannel({ service: 'other', name: 'x' })!.link, null);
    for (const value of [undefined, null, 5, 'x', [], {}, { name: 'x' }, { service: '', name: 'x' }] as (JsonValue | undefined)[]) assert.equal(readChannel(value), null);
  });

  it('has its numbers cut to three digits from ten thousand up', () => {
    const texts = [0, 987, 1230, 9999, 10_000, 12_399, 123_000, 999_999, 1_000_000, 1_230_000, 45_600_000, 999_999_999, 3_456_789_012].map(countText);
    assert.deepEqual(texts, ['0', '987', '1,230', '9,999', '10K', '12.3K', '123K', '999K', '1M', '1.23M', '45.6M', '999M', '3.45B']);
    // Every number YouTube can give comes out as it is, whatever the floats do.
    for (let n = 100; n < 1000; n++) for (const [size, letter] of [[1e3, 'K'], [1e6, 'M']] as const) {
      if (size > 1e3) assert.equal(countText((n * size) / 100), `${n / 100}${letter}`);
      assert.equal(countText((n * size) / 10), `${n / 10}${letter}`);
      assert.equal(countText(n * size), `${n}${letter}`);
    }
  });

  it('is said in the words of its service', () => {
    const report = readChannel(VALUE)!;
    assert.deepEqual([followersText(report), followersWord(report)], ['123K', 'subscribers']);
    assert.deepEqual(statTexts(report, { views: true, videos: true }), ['34.5M views', '412 videos']);
    assert.deepEqual(statTexts({ ...report, views: 1, videos: 1 }, { views: true, videos: true }), ['1 view', '1 video']);
    assert.deepEqual(statTexts({ ...report, views: null }, { views: true, videos: false }), []);
    assert.equal(channelSaid(report, ['412 videos']), 'Example on YouTube, 123,000 subscribers, 412 videos');
    const hidden = { ...report, followers: null };
    assert.deepEqual([followersText(hidden), channelSaid(hidden, [])], ['Hidden', 'Example on YouTube, subscribers hidden']);
    const live = readChannel({ service: 'twitch', name: 'Live', link: 'https://www.twitch.tv/live', followers: 8420, views: null, videos: null })!;
    assert.deepEqual([followersText(live), followersWord(live), statTexts(live, { views: true, videos: true })], ['8,420', 'followers', []]);
    assert.equal(channelSaid(live, []), 'Live on Twitch, 8,420 followers');
    // A server newer than the app can know more services.
    const other = { ...report, service: 'other', followers: 1 };
    assert.deepEqual([serviceName('other'), followersWord(other)], ['other', 'follower']);
  });
});

describe('channelCard', () => {
  const TEXTS: ChannelTexts = { name: 'Example Studio', service: 'YouTube', icon: true, channels: 1, followers: '45.6M', word: 'subscribers', stats: ['34.5M views', '412 videos'] };
  const LONG: ChannelTexts = { ...TEXTS, name: 'A channel with a name that goes on and on and on', followers: '9,999' };

  it('fits in the card whatever its size', () => {
    for (const texts of [TEXTS, LONG, { ...TEXTS, stats: [] }, { ...TEXTS, channels: 5 }, { ...TEXTS, icon: false, channels: 3 }]) {
      for (let width = 64; width <= 760; width += 5) for (let height = 34; height <= 760; height += 5) {
        const card = channelCard({ width, height }, texts);
        const name = `${width} x ${height}: ${JSON.stringify(card)}`;
        const line = lineOf(card.text);
        const { at, lines } = card.more;
        // Without an icon the name of the service may lose its end on the narrowest, as the name of the channel does.
        if (texts.icon || width >= 90) assert.ok(widthOf(serviceText(texts, card.service), card.text) <= width, name);
        const top = (card.pair ? line : 0) + rateLineOf(card.rate) + (card.change === 'under' ? line : 0) + (card.note === undefined ? 0 : line);
        assert.ok(top + (at === 'under' ? PART_GAP + lines.length * line : 0) <= height, name);
        const left = at === 'beside' ? widthOf(texts.followers, card.rate) + SIDE_GAP : 0;
        for (const text of lines) assert.ok(left + widthOf(text, card.text) <= width, name);
        if (at === 'beside') assert.ok(lines.length * line <= rateLineOf(card.rate), name);
        assert.ok(lines.length === 0 || lines.some(text => text === texts.word || text.includes(texts.stats[0]) || text === texts.stats[1]), name);
      }
    }
  });

  it('has the icon always, and the name of the service and a dot for each channel where they fit', () => {
    const line = (width: number, channels: number, icon = true) => channelCard({ width, height: 142 }, { ...TEXTS, channels, icon }).service;
    assert.deepEqual(line(146, 1), { named: true, dots: 0 });
    assert.deepEqual(line(320, 5), { named: true, dots: 5 });
    assert.deepEqual(line(146, 2), { named: true, dots: 2 });
    assert.deepEqual(line(110, 5), { named: false, dots: 5 });
    assert.deepEqual(line(62, 1), { named: false, dots: 0 });
    assert.deepEqual(line(62, 5), { named: false, dots: 0 });
    assert.deepEqual(line(62, 5, false), { named: true, dots: 0 });
    assert.deepEqual(channelKeysOf({ value: 'a', channel3: 'c', channel2: 'b', feed2: 'x' }), ['a', 'b', 'c']);
  });

  it('says whose numbers they are on every usual card, and more on a bigger one', () => {
    const shows = (width: number, height: number, texts = TEXTS) => {
      const { change, note, more } = channelCard({ width, height }, texts);
      return [change, note, more.at, ...more.lines];
    };
    // One row, half and full width; two rows by two columns.
    assert.notEqual(shows(146, 58)[0], 'none');
    assert.notEqual(shows(146, 58, LONG)[0], 'none');
    assert.deepEqual(shows(320, 58), ['beside', undefined, 'beside', 'subscribers', '34.5M views', '412 videos']);
    assert.deepEqual(shows(146, 142).slice(1), ['subscribers', 'under', '34.5M views · 412 videos']);
    assert.deepEqual(shows(110, 142).slice(1), ['subscribers', 'under', '34.5M views', '412 videos']);
    assert.deepEqual(shows(320, 142), ['beside', 'subscribers', 'under', '34.5M views · 412 videos']);
  });
});
