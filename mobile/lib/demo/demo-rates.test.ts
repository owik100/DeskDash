import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readRate } from '../rates/rate.ts';
import { readYear } from '../rates/span.ts';
import { demoRate } from './demo-rates.ts';

/** Thursday, 2026-12-24, 12:00 UTC. */
const T0 = Date.UTC(2026, 11, 24, 12) / 1000;
const at = (key: string, t = T0) => readRate(demoRate(key, t));

test('a currency has a rate for each working day, a coin one now', () => {
  const euro = at('currency.eur_pln.rate')!;
  assert.deepEqual([euro.base, euro.quote, euro.date, euro.history.length, euro.days], ['EUR', 'PLN', '2026-12-24', 262, 365]);
  assert.ok(euro.rate > 4.2 && euro.rate < 4.7);
  assert.equal(at('currency.eur_pln.rate', T0 + 3 * 86400)!.date, '2026-12-25', 'on Sunday it is of Friday');
  assert.equal(at('currency.eur_pln.rate', T0 + 3 * 86400)!.rate, at('currency.eur_pln.rate', T0 + 86400)!.rate);

  const coin = at('crypto.bitcoin_usd.rate')!;
  assert.deepEqual([coin.base, coin.name, coin.date, coin.history.length, coin.days], ['BTC', 'Bitcoin', null, 168, 7]);
  assert.equal(coin.rate, coin.history[167]);
  assert.ok(Math.abs(coin.change! - (coin.rate / coin.history[143] - 1) * 100) < 0.01, 'over 24 hours');
  assert.ok(Math.abs(coin.weekChange! - (coin.rate / coin.history[0] - 1) * 100) < 0.01 && euro.weekChange === null);
  assert.deepEqual(at('crypto.bitcoin_usd.rate', T0 + 299), coin, 'the same for five minutes');

  const year = readYear(demoRate('crypto.bitcoin_usd.year', T0))!;
  assert.deepEqual([year.rates.length, year.days, year.rates[365]], [366, 365, coin.rate]);
  assert.equal(year.rates[364], coin.history[143], 'the same course as the week');
});

test('what the demo does not know has none', () => {
  for (const key of ['currency.eur_eur.rate', 'currency.eur_xyz.rate', 'crypto.nope_usd.rate', 'currency.eur_usd.year', 'crypto.constructor_usd.rate', 'weather.n51-51_w0-13.report', 'cpu.usage']) {
    assert.equal(demoRate(key, T0), undefined, key);
  }
});
