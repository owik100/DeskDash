import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ICON_GAP, PART_GAP, SIDE_GAP, TEXT_GAP, lineOf, rateCard, rateLineOf, widthOf, withPeriod, type RateTexts } from './rate-card.ts';

const EURO: RateTexts = { pair: 'EUR/PLN', rate: '4.4325', change: '▼ 0.03%', period: '30d', notes: ['Euro · 23 Dec', '23 Dec'], span: '30 days', spread: '4.4228 – 4.4838' };
const BITCOIN: RateTexts = { pair: 'BTC/PLN', rate: '201,225', change: '▲ 2.64%', period: '7d', notes: ['Bitcoin', 'Bitcoin'], span: '7 days', spread: '189,710 – 201,225' };
const LONG: RateTexts = { pair: 'FIGR_HELOC/IDR', rate: '860,123,456', change: '▲ 12.64%', period: '24h', notes: ['Figure Heloc · as of 14:15', 'as of 14:15'], span: '7 days', spread: '810,123,456 – 880,123,456' };
const TINY: RateTexts = { ...LONG, pair: 'SHIB/PLN', rate: '0.00001335' };
const BARE: RateTexts = { pair: 'EUR/PLN', rate: '4.4325', notes: [] };

describe('rateCard', () => {
  it('fits in the card whatever its size and texts', () => {
    for (const texts of [EURO, BITCOIN, LONG, TINY, BARE, { ...BITCOIN, icon: true }, { ...TINY, icon: true }]) for (const chart of [true, false]) {
      for (let width = 64; width <= 760; width += 5) for (let height = 34; height <= 760; height += 5) {
        const card = rateCard({ width, height }, texts, chart);
        const name = `${width} x ${height}: ${JSON.stringify({ texts, card })}`;
        const part = card.chart;
        assert.ok(card.rate >= 10 && card.rate <= 44, name);
        // A coin worth almost nothing on the narrowest cards may lose its last digit.
        assert.ok(widthOf(texts.rate, card.rate) <= card.width || (card.rate === 10 && width < 72), name);
        const down = (card.pair ? lineOf(card.text) : 0) + rateLineOf(card.rate) + (card.change === 'under' ? lineOf(card.text) : 0) + (card.note === undefined ? 0 : lineOf(card.text));
        const under = part?.at === 'under' ? PART_GAP + part.height + (part.caption === 'none' ? 0 : lineOf(card.text)) : 0;
        assert.ok(down + under <= height, `${down} + ${under} in ${name}`);
        const icon = card.icon > 0 ? card.icon + ICON_GAP : 0;
        if (icon > 0) assert.ok(texts.icon && card.pair && card.icon <= lineOf(card.text) && icon + widthOf(texts.pair, card.text) <= card.width, name);
        if (card.change === 'beside') assert.ok(card.pair && icon + widthOf(texts.pair, card.text) + TEXT_GAP + widthOf(card.period ? withPeriod(texts) : texts.change!, card.text) <= card.width, name);
        if (card.period) assert.ok(card.change !== 'none' && widthOf(withPeriod(texts), card.text) <= card.width, name);
        if (card.note !== undefined) assert.ok(widthOf(card.note, card.text) <= card.width, name);
        assert.ok(chart || part === undefined, name);
        if (!part) continue;
        assert.ok(part.height >= 28 && part.width >= 60, name);
        if (part.at === 'beside') assert.ok(card.width + SIDE_GAP + part.width <= width && part.height <= height, name);
        if (part.caption === 'both') assert.ok(widthOf(texts.span!, card.text) + widthOf(texts.spread!, card.text) < part.width, name);
      }
    }
  });

  it('shows more on a bigger card, the same on both usual phones', () => {
    const shows = (width: number, height: number, texts: RateTexts) => {
      const { pair, change, note, chart } = rateCard({ width, height }, texts, true);
      return [pair && 'pair', change !== 'none' && 'change', note && 'note', chart && `chart ${chart.at} ${chart.caption}`].filter(Boolean).join(', ');
    };
    // The rooms of untitled cards: upright, then on a phone lying down.
    for (const texts of [EURO, BITCOIN]) {
      for (const [w, h] of [[70, 63], [70, 75], [65, 54]]) assert.match(shows(w, h, texts), /^pair, change/, `1 x 1: ${w} x ${h}`);
      for (const [w, h] of [[164, 63], [164, 75], [155, 54]]) assert.match(shows(w, h, texts), /^pair, change/, `2 x 1: ${w} x ${h}`);
      for (const [w, h] of [[353, 63], [353, 75], [334, 54], [692, 54], [258, 75]]) assert.match(shows(w, h, texts), /^pair, change.*chart beside none$/, `3, 4 or 8 x 1: ${w} x ${h}`);
      for (const [w, h] of [[70, 150], [70, 174], [65, 132]]) assert.match(shows(w, h, texts), /^pair, change.*chart under/, `1 x 2: ${w} x ${h}`);
      for (const [w, h] of [[152, 138], [152, 162], [143, 120], [246, 162]]) assert.match(shows(w, h, texts), /^pair, change, note, chart under/, `2 or 3 x 2: ${w} x ${h}`);
      for (const [w, h] of [[341, 162], [341, 237], [322, 198], [341, 360], [680, 276], [246, 237]]) assert.equal(shows(w, h, texts), 'pair, change, note, chart under both', `bigger: ${w} x ${h}`);
    }
  });

  it('the change says its days on every usual card', () => {
    for (const texts of [EURO, BITCOIN]) for (const chart of [true, false]) {
      for (const [w, h] of [[70, 63], [70, 75], [70, 150], [164, 63], [155, 54], [353, 63], [334, 54], [152, 138], [143, 120], [341, 162], [322, 198]]) {
        assert.ok(rateCard({ width: w, height: h }, texts, chart).period, `${texts.pair} ${w} x ${h}, chart ${chart}`);
      }
    }
    assert.ok(!rateCard({ width: 64, height: 54 }, LONG, true).period, 'the first to go');
  });

  it('a coin has its icon on every usual card but the narrowest, and at most the line under the chart is lost for it', () => {
    const COIN = { ...BITCOIN, period: '24h', icon: true };
    const icon = (w: number, h: number, chart = true) => rateCard({ width: w, height: h }, COIN, chart).icon > 0;
    for (const [w, h] of [[164, 63], [155, 54], [353, 63], [152, 138], [143, 120], [341, 162], [322, 198], [680, 276]]) assert.ok(icon(w, h), `${w} x ${h}`);
    assert.ok(!icon(70, 63) && !icon(70, 30));
    for (let width = 64; width <= 760; width += 7) for (let height = 34; height <= 400; height += 7) {
      const [own, plain] = [COIN, { ...COIN, icon: false }].map(texts => rateCard({ width, height }, texts, true));
      const name = `${width} x ${height}: ${JSON.stringify({ own, plain })}`;
      // More is fine: under the rate the change may have room for its days.
      assert.ok(own.change !== 'none' || plain.change === 'none', name);
      assert.ok(own.period || !plain.period, name);
      assert.ok(own.note !== undefined || plain.note === undefined, name);
      assert.equal(own.chart?.at, plain.chart?.at, name);
      assert.ok(own.rate >= plain.rate * 0.85, name);
    }
  });

  it('the rate stays the biggest text, and gets the room of a chart that is off', () => {
    for (const [width, height] of [[70, 63], [152, 138], [341, 162], [353, 63]]) {
      const [on, off] = [true, false].map(chart => rateCard({ width, height }, EURO, chart));
      assert.ok(on.rate > on.text && off.rate >= on.rate, `${width} x ${height}: ${on.rate}, ${off.rate}, texts ${on.text}`);
    }
  });
});
