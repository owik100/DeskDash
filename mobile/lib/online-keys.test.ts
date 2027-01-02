import assert from 'node:assert/strict';
import { test } from 'node:test';

import { onlineKeysOf } from './online-keys.ts';
import type { DashboardWidget } from './protocol/types';

test('the data from the internet is found on every page of a dashboard, each once, also as readings and extra data', () => {
  const page = (id: string, ...binds: DashboardWidget['bind'][]) => ({
    id,
    name: id,
    widgets: binds.map((bind, i) => ({ id: `${id}${i}`, kind: 'value', bind, position: { row: 0, column: 0, rowSpan: 1, columnSpan: 1 } })),
  });
  const [london, tokyo] = ['weather.n51-51_w0-13.report', 'weather.n35-69_e139-69.report'];
  const pages = [
    page('a', { value: 'cpu.usage', detail1: 'claude.limits', detail2: london }, {}),
    page('b', { value: 'codex.30d.used' }, { value: 'claude.limits' }, { value: tokyo }, { value: 'net.ping.time' }, { action: 'media.next' }),
  ];
  assert.deepEqual(onlineKeysOf({ pages }), ['claude.limits', london, 'codex.30d.used', tokyo]);
  assert.deepEqual(onlineKeysOf({ pages: [] }), []);

  const cities = (count: number) => page('c', { value: 'claude.limits' }, ...Array.from({ length: count }, (_, i) => ({ value: `weather.n${10 + i}-00_e10-00.report` })));
  assert.equal(onlineKeysOf({ pages: [cities(12)] }).length, 13);
  assert.deepEqual(onlineKeysOf({ pages: [cities(13)] }), ['claude.limits'], 'more cities than the PC keeps: only those on screen');

  const air = page('q', ...Array.from({ length: 13 }, (_, i) => ({ value: `air.n${10 + i}-00_e10-00.report` })));
  assert.deepEqual(onlineKeysOf({ pages: [{ ...air, widgets: air.widgets.slice(1) }, cities(12)] }).length, 25, 'the air has a limit of its own');
  assert.deepEqual(onlineKeysOf({ pages: [air, cities(1)] }), ['claude.limits', 'weather.n10-00_e10-00.report']);

  const feeds = (count: number) => page('f', ...Array.from({ length: count }, (_, i) => ({ value: `feed.${String(i).padStart(12, '0')}.items` })));
  assert.equal(onlineKeysOf({ pages: [feeds(20), cities(1)] }).length, 22);
  assert.deepEqual(onlineKeysOf({ pages: [feeds(21), cities(1)] }), ['claude.limits', 'weather.n10-00_e10-00.report']);

  const calendars = (count: number) => page('k', ...Array.from({ length: count }, (_, i) => ({ value: `calendar.${String(i).padStart(12, '0')}.events` })));
  assert.equal(onlineKeysOf({ pages: [calendars(20), feeds(20)] }).length, 40, 'calendars have a limit of their own');
  assert.equal(onlineKeysOf({ pages: [calendars(21), feeds(20)] }).length, 20);

  const channel = 'channel.1f0a22b3c4d5.stats';
  assert.deepEqual(onlineKeysOf({ pages: [page('n', { value: channel }, { value: channel })] }), [channel]);

  const [euro, bitcoin] = ['currency.eur_pln.rate', 'crypto.bitcoin_pln.rate'];
  assert.deepEqual(onlineKeysOf({ pages: [page('r', { value: euro }, { value: bitcoin }, { value: euro })] }), [euro, bitcoin]);
  const year = { ...page('y', { value: bitcoin }).widgets[0], kind: 'rate', config: { span: '1y' } };
  assert.deepEqual(onlineKeysOf({ pages: [{ id: 'y', name: 'y', widgets: [year, { ...year, id: 'z' }] }] }), [bitcoin, 'crypto.bitcoin_pln.year']);
  const coins = page('m', ...Array.from({ length: 31 }, (_, i) => ({ value: `crypto.coin-${i}_usd.rate` })));
  assert.deepEqual(onlineKeysOf({ pages: [coins, page('r', { value: euro }), cities(1)] }), [euro, 'claude.limits', 'weather.n10-00_e10-00.report']);
});
