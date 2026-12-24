import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readRate } from '../rates/rate.ts';
import { demoRate } from './demo-rates.ts';

/** Thursday, 2026-12-24, 12:00 UTC. */
const T0 = Date.UTC(2026, 11, 24, 12) / 1000;
const at = (key: string, t = T0) => readRate(demoRate(key, t));

test('a currency has a rate for each working day, a coin one now', () => {
  const euro = at('currency.eur_pln.rate')!;
  assert.deepEqual([euro.base, euro.quote, euro.date, euro.history.length, euro.days], ['EUR', 'PLN', '2026-12-24', 22, 30]);
  assert.ok(euro.rate > 4.2 && euro.rate < 4.7);
  assert.equal(at('currency.eur_pln.rate', T0 + 3 * 86400)!.date, '2026-12-25', 'on Sunday it is of Friday');
  assert.equal(at('currency.eur_pln.rate', T0 + 3 * 86400)!.rate, at('currency.eur_pln.rate', T0 + 86400)!.rate);

  const coin = at('crypto.bitcoin_usd.rate')!;
  assert.deepEqual([coin.base, coin.name, coin.date, coin.history.length, coin.days], ['BTC', 'Bitcoin', null, 42, 7]);
  assert.equal(coin.rate, coin.history[41]);
  assert.ok(Math.abs(coin.change! - (coin.rate / coin.history[35] - 1) * 100) < 0.01, 'over 24 hours');
  assert.deepEqual(at('crypto.bitcoin_usd.rate', T0 + 299), coin, 'the same for five minutes');
});

test('what the demo does not know has none', () => {
  for (const key of ['currency.eur_eur.rate', 'currency.eur_xyz.rate', 'crypto.nope_usd.rate', 'crypto.constructor_usd.rate', 'weather.n51-51_w0-13.report', 'cpu.usage']) {
    assert.equal(demoRate(key, T0), undefined, key);
  }
});
