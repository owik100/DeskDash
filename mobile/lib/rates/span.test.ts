import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { JsonValue } from '../protocol/types';
import { findWidgetKind } from '../protocol/widget-kinds.ts';
import { changeOver, chartHistory, lastDays, periodText, rateKeyOf, ratePairOf, readYear, spanDays, spanText, yearKeyOf } from './span.ts';

const EURO = 'currency.eur_pln.rate';
const BITCOIN = 'crypto.bitcoin_pln.rate';
const widget = (value: string, config?: Record<string, JsonValue>) => ({ id: 'r', kind: 'rate', bind: { value }, config });
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('the pair of a rate', () => {
  it('is in its key', () => {
    assert.deepEqual(ratePairOf(EURO), { coin: false, base: 'eur', quote: 'pln' });
    assert.deepEqual(ratePairOf('crypto.usd-coin_eur.rate'), { coin: true, base: 'usd-coin', quote: 'eur' });
    for (const key of [EURO, BITCOIN]) assert.equal(rateKeyOf(ratePairOf(key)!), key);
    for (const other of [undefined, 'cpu.usage', 'crypto.bitcoin_pln.year', 'currency.eur.rate']) assert.equal(ratePairOf(other), undefined);
  });
});

describe('the days of the chart', () => {
  it('are 30 of a currency and 7 of a coin unless chosen, and every choice has its days', () => {
    assert.equal(spanDays(widget(EURO)), 30);
    assert.equal(spanDays(widget(BITCOIN)), 7);
    assert.equal(spanDays(widget(BITCOIN, { span: 'constructor' })), 7);
    const option = findWidgetKind('rate')!.options.find(o => o.name === 'span');
    assert.ok(option?.type === 'choice');
    assert.deepEqual(option.choices.map(c => spanDays(widget(BITCOIN, { span: c.value }))), [7, 1, 7, 30, 90, 365]);
    for (const c of option.choices.slice(1)) assert.equal(spanText(spanDays(widget(BITCOIN, { span: c.value }))), c.label);
    assert.equal(spanDays(widget(EURO, { span: '1d' })), 7, 'a currency has one rate a day');
  });

  it('only a coin with a chart longer than a week needs its year', () => {
    assert.equal(yearKeyOf(widget(BITCOIN, { span: '30d' })), 'crypto.bitcoin_pln.year');
    for (const none of [widget(BITCOIN), widget(BITCOIN, { span: '1d' }), widget(BITCOIN, { span: '1y', chart: false }), widget(EURO, { span: '1y' }), { ...widget(BITCOIN, { span: '1y' }), kind: 'value' }]) {
      assert.equal(yearKeyOf(none), undefined);
    }
  });

  it('are cut from the end of the history', () => {
    assert.deepEqual(lastDays({ rates: upTo(168), days: 7 }, 1).rates.length, 25, 'every hour of a day');
    assert.deepEqual(lastDays({ rates: upTo(366), days: 365 }, 30), { rates: upTo(366).slice(-31), days: 30 });
    // Working days: 255 in a year.
    assert.deepEqual(lastDays({ rates: upTo(255), days: 365 }, 7), { rates: [249, 250, 251, 252, 253, 254], days: 7 });
    assert.deepEqual(lastDays({ rates: [1, 2, 3], days: 7 }, 30), { rates: [1, 2, 3], days: 7 });
    assert.deepEqual(lastDays({ rates: [], days: 0 }, 30), { rates: [], days: 0 });
    assert.equal(lastDays({ rates: [1, 2, 3], days: 365 }, 7).rates.length, 2, 'always a line');
  });

  it('come from the year once it is there, ending at the price now, and from the week until then', () => {
    const coin = { history: upTo(168), days: 7, rate: 1000 };
    const year = readYear({ at: 1, history: upTo(366), days: 365 });
    const month = chartHistory(coin, year, 30);
    assert.deepEqual([month.days, month.rates.length, month.rates[0], month.rates[30]], [30, 31, 335, 1000]);
    assert.deepEqual(chartHistory(coin, undefined, 30), { rates: coin.history, days: 7 });
    assert.equal(chartHistory(coin, year, 1).rates.length, 25);
    for (const bad of [undefined, null, 3, [], {}, { history: [1], days: 365 }, { history: [1, 2] }]) assert.equal(readYear(bad as never), undefined);
  });
});

describe('the change', () => {
  const coin = { change: 2.6, weekChange: 6.04 };
  const euro = { change: -0.03, weekChange: null };
  const of = (config: Record<string, JsonValue>, report: { change: number | null; weekChange: number | null }, rates: number[], days: number) => {
    const { percent, days: over } = changeOver({ config }, report, { rates, days });
    return [percent === null ? null : Number(percent.toFixed(2)), over];
  };

  it('is over the days of the chart', () => {
    assert.deepEqual(of({}, euro, [4, 5, 4.4], 30), [10, 30]);
    assert.deepEqual(of({}, euro, [4, 5, 4.4], 7), [10, 7]);
    assert.deepEqual(of({}, coin, [200, 90, 100], 365), [-50, 365]);
    assert.deepEqual(of({}, coin, [100, 105.9], 7), [6.04, 7], 'the one in its currency, not of the chart in dollars');
    assert.deepEqual(of({}, { ...coin, weekChange: null }, [100, 105.9], 7), [5.9, 7]);
    assert.deepEqual(of({}, coin, [100, 102.5], 1), [2.6, 1]);
  });

  it('is of the last day when asked for, without a chart and without a history', () => {
    assert.deepEqual(of({ changeOver: 'day' }, euro, [4, 4.4], 30), [-0.03, 1]);
    assert.deepEqual(of({ chart: false }, coin, [4, 4.4], 7), [2.6, 1]);
    for (const [rates, days] of [[[], 0], [[4], 30], [[0, 4], 30]] as const) assert.deepEqual(of({}, euro, [...rates], days), [-0.03, 1]);
    assert.deepEqual(of({}, { change: null, weekChange: null }, [], 0), [null, 1]);
  });

  it('says its days in short', () => {
    assert.deepEqual([[1, true], [1, false], [7, true], [30, false], [365, true]].map(([days, isCoin]) => periodText(days as number, isCoin as boolean)), ['24h', '1d', '7d', '30d', '1y']);
  });
});
