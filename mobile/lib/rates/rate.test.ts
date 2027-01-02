import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coinIconOf } from './coin-icons.ts';
import { amountText, changeText, chartRange, noteTexts, pairText, readRate, spreadText, type RateReport } from './rate.ts';

/** As the server sent them on 2026-12-24, the histories shortened. */
const EURO = { at: 1798117200, base: 'EUR', name: 'Euro', quote: 'PLN', rate: 4.4325, change: -0.029, weekChange: null, date: '2026-12-23', history: [4.4599, 4.4838, 4.4228, 4.4325], days: 30 };
const BITCOIN = { at: 1798117200, base: 'BTC', name: 'Bitcoin', quote: 'PLN', rate: 201225, change: 2.642, weekChange: 6.039, date: null, history: [189710, 201225], days: 7 };
const read = (value: object): RateReport => readRate(value as never)!;

describe('coinIconOf', () => {
  it('knows a coin by its id, never by its symbol, and no currency', () => {
    assert.equal(coinIconOf('crypto.bitcoin_usd.rate')?.disc, '#f7931a');
    assert.ok(coinIconOf('crypto.avalanche-2_pln.rate') && coinIconOf('crypto.usd-coin_eur.rate'));
    for (const key of [undefined, '', 'crypto.btc_usd.rate', 'crypto.constructor_usd.rate', 'crypto.bitcoin_usd.year', 'currency.eur_pln.rate']) assert.equal(coinIconOf(key), undefined, key);
  });
});

describe('readRate', () => {
  it('reads a currency and a coin', () => {
    assert.deepEqual(read(EURO), { ...EURO, at: EURO.at * 1000 });
    assert.equal(pairText(read(BITCOIN)), 'BTC/PLN');
    assert.deepEqual([read(BITCOIN).date, read(BITCOIN).weekChange], [null, 6.039]);
  });

  it('is null for anything else, and goes without the parts that are not known', () => {
    for (const bad of [undefined, null, 5, 'x', [], {}, { ...EURO, rate: null }, { ...EURO, base: '' }, { ...EURO, at: 'now' }]) assert.equal(readRate(bad as never), null);
    const bare = read({ at: 1, base: 'EUR', quote: 'PLN', rate: 4, change: null, date: 'soon', history: [1, null, 'x', 2] });
    assert.deepEqual([bare.name, bare.change, bare.date, bare.history, bare.days], ['', null, null, [1, 2], 0]);
    assert.equal(bare.weekChange, null, 'a server that does not send it');
    assert.equal(changeText(bare.change), undefined);
  });
});

describe('the texts of a rate', () => {
  it('an amount has the digits worth reading', () => {
    const texts = (isCoin: boolean, ...values: number[]) => values.map(v => amountText(v, isCoin));
    assert.deepEqual(texts(false, 4.4325, 0.02566144, 172.73, 24.315, 4438.784, 19674.91, 0.000050826), ['4.4325', '0.02566', '172.73', '24.3150', '4,438.78', '19,675', '0.00005083']);
    assert.deepEqual(texts(true, 201225, 6511.03, 84.2134, 1.0003, 0.5123, 0.00001335, 860123456), ['201,225', '6,511.03', '84.21', '1.0003', '0.5123', '0.00001335', '860,123,456']);
    assert.deepEqual(texts(true, 0, 1000, 0.1), ['0.0000', '1,000.00', '0.1000']);
  });

  it('a change has an arrow, unless it rounds to none', () => {
    assert.deepEqual(changeText(2.642), { text: '▲ 2.64%', direction: 'up', spoken: 'up 2.64%' });
    assert.deepEqual(changeText(-0.029), { text: '▼ 0.03%', direction: 'down', spoken: 'down 0.03%' });
    assert.deepEqual(changeText(-0.004), { text: '0.00%', direction: 'same', spoken: 'no change' });
  });

  it('a currency says its day, a coin the time only once it is old', () => {
    assert.deepEqual(noteTexts(read(EURO), false), ['Euro · 23 Dec', '23 Dec']);
    assert.deepEqual(noteTexts(read(EURO), true), ['Euro · 23 Dec', '23 Dec']);
    assert.deepEqual(noteTexts(read(BITCOIN), false), ['Bitcoin', 'Bitcoin']);
    assert.match(noteTexts(read(BITCOIN), true)[0], /^Bitcoin · as of \d\d:\d\d$/);
  });

  it('the chart has its lowest and highest rate, and room for a flat line', () => {
    assert.equal(spreadText(EURO.history, false), '4.4228 – 4.4838');
    assert.equal(spreadText(BITCOIN.history, true), '189,710 – 201,225');
    assert.equal(spreadText([4], false), undefined);
    const { min, max } = chartRange([4, 5]);
    assert.ok(min < 4 && min > 3.8 && max > 5 && max < 5.2);
    for (const flat of [[1, 1], [0, 0], [0.00001, 0.00001]]) {
      const range = chartRange(flat);
      assert.ok(range.min < flat[0] && range.max > flat[0], JSON.stringify(flat));
    }
  });
});
