/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { Dashboard } from '../protocol/types';
import { DEMO_CATALOG, DEMO_DASHBOARD } from './demo-data.ts';
import { simulatedAnswer } from './simulated-api.ts';
import { SimulatedServer } from './simulation.ts';

// Run with: npm test

const options = { version: '0.1.0', now: () => 1_800_000_000_000 };
const fresh = () => new SimulatedServer();
const ask = (server: SimulatedServer, method: string, path: string, body?: unknown) => simulatedAnswer(server, method, path, body, options);
const mine = (changes: Partial<Dashboard> = {}): Dashboard => ({ ...structuredClone(DEMO_DASHBOARD), id: 'mine', name: 'Mine', ...changes });

describe('simulatedAnswer', () => {
  test('the catalog is the demo catalog', () => {
    assert.deepEqual(ask(fresh(), 'GET', '/api/catalog'), { status: 200, body: DEMO_CATALOG });
  });

  test('a saved dashboard is listed with its file', () => {
    const server = fresh();

    const saved = ask(server, 'PUT', '/api/admin/dashboards/mine', mine());
    const list = ask(server, 'GET', '/api/admin/dashboards').body as { dashboards: { id: string; file: string; pages: number }[]; problems: unknown[] };

    assert.deepEqual(saved, { status: 200, body: { id: 'mine', file: 'mine.json', created: true } });
    assert.deepEqual(list.dashboards.map(d => [d.id, d.file, d.pages]), [['demo', 'demo.json', DEMO_DASHBOARD.pages.length], ['mine', 'mine.json', DEMO_DASHBOARD.pages.length]]);
    assert.deepEqual(list.problems, []);
  });

  test('a dashboard with problems: 400 with the problems, as the server answers', () => {
    const answer = ask(fresh(), 'PUT', '/api/admin/dashboards/mine', mine({ name: '' }));

    assert.equal(answer.status, 400);
    const body = answer.body as { error: string; problems: string[] };
    assert.equal(body.error, 'The dashboard has problems; nothing was saved.');
    assert.deepEqual(body.problems, ['name: must not be empty.']);
  });

  test('the id in the path must be the id in the body', () => {
    const server = fresh();
    const answer = ask(server, 'PUT', '/api/admin/dashboards/other', mine());

    assert.equal(answer.status, 400);
    assert.equal((answer.body as { problems: string[] }).problems.length, 1);
    assert.deepEqual(server.dashboards().map(d => d.id), ['demo']);
  });

  test('saving or opening a dashboard puts it on the phone', () => {
    const server = fresh();
    ask(server, 'PUT', '/api/admin/dashboards/mine', mine());
    assert.equal(server.phoneDashboardId(), 'mine');

    const opened = ask(server, 'GET', '/api/dashboards/demo');

    assert.equal(opened.status, 200);
    assert.equal((opened.body as Dashboard).id, 'demo');
    assert.equal(server.phoneDashboardId(), 'demo');
  });

  test('an unknown dashboard: 404', () => {
    assert.equal(ask(fresh(), 'GET', '/api/dashboards/nope').status, 404);
    assert.equal(ask(fresh(), 'DELETE', '/api/admin/dashboards/nope').status, 404);
  });

  test('deleting the last dashboard leaves the phone without one', () => {
    const server = fresh();

    assert.deepEqual(ask(server, 'DELETE', '/api/admin/dashboards/demo'), { status: 204 });

    assert.deepEqual((ask(server, 'GET', '/api/admin/dashboards').body as { dashboards: unknown[] }).dashboards, []);
    assert.deepEqual(ask(server, 'GET', '/api/dashboards').body, []);
    const devices = ask(server, 'GET', '/api/admin/devices').body as { devices: { name: string; dashboardId?: string }[] };
    assert.equal(devices.devices.length, 1);
    assert.equal(devices.devices[0].dashboardId, undefined);
  });

  test('the status: the simulation version and one phone', () => {
    const status = ask(fresh(), 'GET', '/api/admin/status').body as { version: string; devices: { device: string }[]; features: { state: string }[] };

    assert.equal(status.version, '0.1.0 (simulation)');
    assert.deepEqual(status.devices.map(d => d.device), ['Demo phone']);
    assert.ok(status.features.length > 0 && status.features.every(f => f.state === 'available'));
  });

  test('data by pattern: only the matching keys', () => {
    const body = ask(fresh(), 'GET', '/api/data?keys=gpu.*').body as { values: Record<string, { v: unknown }> };

    assert.deepEqual(Object.keys(body.values).sort(), [
      'gpu.0.fan.percent',
      'gpu.0.fan.rpm',
      'gpu.0.memory.total',
      'gpu.0.memory.usage',
      'gpu.0.memory.used',
      'gpu.0.name',
      'gpu.0.power',
      'gpu.0.temp',
      'gpu.0.usage',
    ]);
    assert.equal(body.values['gpu.0.name'].v, 'Demo GPU');
  });

  test('the currencies and coins to choose from, each with a rate', () => {
    const currencies = ask(fresh(), 'GET', '/api/admin/rates/currencies').body as { code: string }[];
    const coins = ask(fresh(), 'GET', '/api/admin/rates/coins').body as { id: string; symbol: string; name: string }[];
    assert.deepEqual(coins[0], { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' });
    const keys = [...currencies.filter(c => c.code !== 'USD').map(c => `currency.${c.code.toLowerCase()}_usd.rate`), ...coins.map(c => `crypto.${c.id}_pln.rate`)];
    const body = ask(fresh(), 'GET', `/api/data?keys=${keys.join(',')}`).body as { values: Record<string, unknown> };
    assert.deepEqual(Object.keys(body.values), keys);
  });

  test('cities by name, each with weather, and a word on which there are when none is found', () => {
    const found = ask(fresh(), 'GET', `/api/admin/weather/places?name=${encodeURIComponent('krakó')}&lang=pl`);
    assert.deepEqual(found, { status: 200, body: [{ name: 'Kraków', region: 'Lesser Poland', country: 'Poland', key: 'weather.n50-06_e19-94.report' }] });
    const body = ask(fresh(), 'GET', '/api/data?keys=weather.n50-06_e19-94.report').body as { values: Record<string, { v: { zone: string } }> };
    assert.equal(body.values['weather.n50-06_e19-94.report'].v.zone, 'Europe/Warsaw');

    const air = ask(fresh(), 'GET', '/api/data?keys=air.n50-06_e19-94.report').body as { values: Record<string, { v: { zone: string } }> };
    assert.equal(air.values['air.n50-06_e19-94.report'].v.zone, 'Europe/Warsaw');

    const none = ask(fresh(), 'GET', '/api/admin/weather/places?name=par&lang=en');
    assert.deepEqual([none.status, none.body], [200, []]);
    assert.match(none.notice ?? '', /London, New York, Tokyo/);
  });

  test('the calendars to choose from, each with plans and without an address', () => {
    assert.deepEqual(ask(fresh(), 'GET', '/api/admin/obs').body, { port: 4455, hasPassword: true, state: 'ready' });
    assert.equal(ask(fresh(), 'PUT', '/api/admin/obs', { port: 4455 }).status, 502);
    const calendars = ask(fresh(), 'GET', '/api/admin/calendars').body as { id: string; key: string; lost: boolean }[];
    assert.ok(calendars.length > 0);
    assert.deepEqual(Object.keys(calendars[0]), ['id', 'name', 'host', 'key', 'lost']);
    const body = ask(fresh(), 'GET', `/api/data?keys=${calendars.map(c => c.key).join(',')}`).body as { values: Record<string, unknown> };
    assert.deepEqual(Object.keys(body.values), calendars.map(c => c.key));
    const added = ask(fresh(), 'POST', '/api/admin/calendars', { url: 'example.com' });
    assert.equal(added.status, 502);
    assert.match((added.body as { error: string }).error, /made-up/);
    assert.equal(ask(fresh(), 'DELETE', `/api/admin/calendars/${calendars[0].id}`).status, 409);
  });

  test('the apps to choose from, all in the data, and a word on why no other can be added', () => {
    const apps = ask(fresh(), 'GET', '/api/admin/apps').body as { id: string }[];
    const body = ask(fresh(), 'GET', '/api/data?keys=apps.list').body as { values: { 'apps.list': { v: { id: string }[] } } };
    assert.deepEqual(body.values['apps.list'].v.map(app => app.id), apps.map(app => app.id));
    assert.deepEqual(ask(fresh(), 'GET', '/api/admin/apps/installed').body, []);
    const added = ask(fresh(), 'POST', '/api/admin/apps', { target: 'example.com' });
    assert.equal(added.status, 502);
    assert.match((added.body as { error: string }).error, /made-up apps/);
    assert.equal(ask(fresh(), 'PUT', `/api/admin/apps/${apps[0].id}`, { name: 'x' }).status, 409);
    assert.equal(ask(fresh(), 'DELETE', `/api/admin/apps/${apps[0].id}`).status, 409);
    assert.equal(ask(fresh(), 'PUT', `/api/admin/apps/${apps[0].id}/icon`).status, 409);
  });

  test('the shortcuts to choose from, and a word on why no other can be added', () => {
    const shortcuts = ask(fresh(), 'GET', '/api/admin/shortcuts').body as { id: string }[];
    const body = ask(fresh(), 'GET', '/api/data?keys=shortcuts.list').body as { values: { 'shortcuts.list': { v: { id: string }[] } } };
    assert.deepEqual(body.values['shortcuts.list'].v.map(s => s.id), shortcuts.map(s => s.id));
    assert.equal(ask(fresh(), 'POST', '/api/admin/shortcuts', { keys: 'F5' }).status, 502);
    assert.equal(ask(fresh(), 'PUT', `/api/admin/shortcuts/${shortcuts[0].id}`, { keys: 'F5' }).status, 409);
    assert.equal(ask(fresh(), 'DELETE', `/api/admin/shortcuts/${shortcuts[0].id}`).status, 409);
  });

  test('the feeds to choose from, each with news, and a word on why no other can be added', () => {
    const feeds = ask(fresh(), 'GET', '/api/admin/feeds').body as { id: string; key: string }[];
    assert.ok(feeds.length > 0);
    const body = ask(fresh(), 'GET', `/api/data?keys=${feeds.map(f => f.key).join(',')}`).body as { values: Record<string, unknown> };
    assert.deepEqual(Object.keys(body.values), feeds.map(f => f.key));
    const added = ask(fresh(), 'POST', '/api/admin/feeds', { url: 'example.com' });
    assert.equal(added.status, 502);
    assert.match((added.body as { error: string }).error, /made-up feeds/);
    assert.equal(ask(fresh(), 'DELETE', `/api/admin/feeds/${feeds[0].id}`).status, 409);
  });

  test('opening a folder: nothing to open, and a word on why', () => {
    const answer = ask(fresh(), 'POST', '/api/admin/dashboards/folder/open');

    assert.equal(answer.status, 204);
    assert.equal(answer.notice, 'Opening folders works in DeskDash on your PC. Here, the dashboards are kept in your browser.');
  });

  test('a path the simulation does not know: 404 with a plain error', () => {
    assert.deepEqual(ask(fresh(), 'GET', '/api/admin/logs'), { status: 404, body: { error: 'Not part of the simulation.' } });
  });
});
