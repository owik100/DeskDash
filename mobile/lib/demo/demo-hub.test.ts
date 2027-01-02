/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { DeskClient } from '../protocol/client.ts';
import type { DataMessage, DataValue, JsonValue } from '../protocol/types';
import { layoutGrid } from '../grid-layout.ts';
import { WidgetKinds, findWidgetKind, widgetProblems } from '../protocol/widget-kinds.ts';
import { readApps } from '../apps/apps.ts';
import { demoAppImage, demoAppShapes } from './demo-app-pictures.ts';
import { DEMO_APPS, demoApps } from './demo-apps.ts';
import { readObs } from '../obs/obs.ts';
import { demoObs } from './demo-obs.ts';
import { DEMO_CATALOG, DEMO_DASHBOARD, DEMO_HISTORY_KEYS, DEMO_URL, demoDataValue, demoValues, initialAudio } from './demo-data.ts';
import { DemoHub } from './demo-hub.ts';
import { demoRate } from './demo-rates.ts';
import { demoCalendar } from './demo-calendars.ts';
import { demoChannel } from './demo-channels.ts';
import { demoFeed } from './demo-feeds.ts';
import { DEMO_SHORTCUTS, demoShortcuts } from './demo-shortcuts.ts';
import { demoAir, demoWeather } from './demo-weather.ts';
import { simulatedAnswer } from './simulated-api.ts';
import { SimulatedServer } from './simulation.ts';

// Run with: npm test

const settle = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
/** Waits until it is so, however busy the computer is; gives up after two seconds, and the test says what is wrong. */
async function until(so: () => boolean) {
  for (const end = Date.now() + 2000; !so() && Date.now() < end; ) await settle();
}
const T0 = 1_800_000_000_000;

let client: DeskClient | undefined;
const hubs: DemoHub[] = [];

afterEach(async () => {
  await Promise.all(hubs.splice(0).map(hub => hub.stop()));
});

afterEach(() => {
  client?.pause();
  client = undefined;
});

/** A client on the demo, watching the keys; what each key last got. */
async function demoClient(keys: string[], hub = new DemoHub({ now: () => T0, tickMs: 10 })) {
  client = new DeskClient({ url: DEMO_URL, device: 'test phone', token: () => 'demo', createHub: () => hub });
  for (const key of keys) client.watch(key, () => {});
  client.start();
  await until(() => client!.getState().status === 'connected' && keys.every(key => client!.get(key) !== undefined));
  const seen = { get: (key: string) => client!.get(key) };
  return { client, seen };
}

describe('demo data', () => {
  test('every key a demo widget shows is in the demo catalog and has a value', () => {
    const keys = new Set(DEMO_CATALOG.keys.map(key => key.key));
    const values = demoValues(T0 / 1000, initialAudio());
    for (const page of DEMO_DASHBOARD.pages) {
      for (const widget of page.widgets) {
        for (const [slot, key] of Object.entries(widget.bind)) {
          const bound = findWidgetKind(widget.kind)?.binds.find(bind => bind.name === slot);
          if (bound?.target === 'key' && bound.unlisted) {
            assert.ok(demoWeather(key, T0 / 1000) ?? demoAir(key, T0 / 1000) ?? demoRate(key, T0 / 1000) ?? demoFeed(key, T0 / 1000) ?? demoChannel(key, T0 / 1000) ?? demoCalendar(key, T0 / 1000) ?? demoApps(key) ?? demoShortcuts(key) ?? demoObs(key, T0 / 1000), `${key} has no value`);
          } else if (bound?.target === 'action') {
            assert.ok(DEMO_CATALOG.actions.some(action => action.id === key), `${widget.id}: no action ${key}`);
          } else {
            assert.ok(keys.has(key), `${widget.id}: ${key} is not in the catalog`);
            assert.notEqual(values[key], undefined, `${key} has no value`);
          }
        }
      }
    }
  });

  test('CPU goes above its warning level for a while and comes back', () => {
    const cpu = Array.from({ length: 45 }, (_, i) => demoValues(i, initialAudio())['cpu.usage'] as number);
    assert.ok(cpu.some(value => value >= 80), `never busy: ${cpu.join(' ')}`);
    assert.ok(cpu.filter(value => value < 80).length > 30);
    assert.ok(cpu.every(value => value >= 1 && value <= 100));
  });

  test('levels are marked as the server marks them: at or above', () => {
    assert.deepEqual(demoDataValue('cpu.usage', 79), { v: 79 });
    assert.deepEqual(demoDataValue('cpu.usage', 80), { v: 80, w: { 'demo/main-cpu': 'warning', 'demo/cpu': 'warning' } });
    assert.deepEqual(demoDataValue('cpu.usage', 95), { v: 95, w: { 'demo/main-cpu': 'critical', 'demo/cpu': 'critical' } });
    assert.deepEqual(demoDataValue('audio.volume', 100), { v: 100 });
  });
});

describe('DemoHub', () => {
  test('the weather of any place, though it is not in the catalog', async () => {
    const { seen } = await demoClient(['weather.n48-86_e2-35.report', 'weather.nowhere.report']);
    assert.deepEqual(seen.get('weather.n48-86_e2-35.report')?.v, demoWeather('weather.n48-86_e2-35.report', T0 / 1000));
    assert.equal(seen.get('weather.nowhere.report')?.v, null);
  });

  test('the rates, which are not in the catalog either', async () => {
    const { seen } = await demoClient(['crypto.bitcoin_usd.rate', 'currency.eur_xyz.rate']);
    assert.deepEqual(seen.get('crypto.bitcoin_usd.rate')?.v, demoRate('crypto.bitcoin_usd.rate', T0 / 1000));
    assert.equal(seen.get('currency.eur_xyz.rate')?.v, null);
  });

  test('the news of its own feeds', async () => {
    const { seen } = await demoClient(['feed.00000000d001.items', 'feed.1f0a22b3c4d5.items']);
    assert.deepEqual(seen.get('feed.00000000d001.items')?.v, demoFeed('feed.00000000d001.items', T0 / 1000));
    assert.equal(seen.get('feed.1f0a22b3c4d5.items')?.v, null);
  });

  test('the numbers of its own channels', async () => {
    const { seen } = await demoClient(['channel.00000000e001.stats', 'channel.1f0a22b3c4d5.stats']);
    assert.deepEqual(seen.get('channel.00000000e001.stats')?.v, demoChannel('channel.00000000e001.stats', T0 / 1000));
    assert.equal(seen.get('channel.1f0a22b3c4d5.stats')?.v, null);
    assert.equal((demoChannel('twitch.00000000e003.stats', T0 / 1000) as { service: string }).service, 'twitch');
  });

  test('the plans of its own calendars', async () => {
    const { seen } = await demoClient(['calendar.00000000c001.events', 'calendar.1f0a22b3c4d5.events']);
    assert.deepEqual(seen.get('calendar.00000000c001.events')?.v, demoCalendar('calendar.00000000c001.events', T0 / 1000));
    assert.equal(seen.get('calendar.1f0a22b3c4d5.events')?.v, null);
  });

  test('an app of the demo runs once it is opened, a web page does not', async () => {
    const { client, seen } = await demoClient(['apps.list']);
    const running = () => (seen.get('apps.list')?.v as { id: string; running: boolean }[]).filter(app => app.running).map(app => app.id);
    assert.deepEqual(running(), ['demo-1', 'demo-2']);
    assert.deepEqual(await client.action('apps.open', 'demo-6'), { ok: true });
    assert.deepEqual(await client.action('apps.open', 'demo-8'), { ok: true });
    await settle();
    assert.deepEqual(running(), ['demo-1', 'demo-2', 'demo-6']);
    assert.equal((await client.action('apps.open', 'nope')).ok, false);
  });

  test('a shortcut of its own is taken, another is not, and its widgets have only those', async () => {
    const { client } = await demoClient(['shortcuts.list']);
    assert.deepEqual(await client.action('shortcuts.press', 'demo-k2'), { ok: true });
    assert.equal((await client.action('shortcuts.press', 'Ctrl+C')).ok, false);
    for (const widget of DEMO_DASHBOARD.pages.flatMap(page => page.widgets).filter(w => w.kind === 'shortcuts')) {
      for (const id of widget.config!.shortcuts as string[]) assert.ok(DEMO_SHORTCUTS.some(s => s.id === id), id);
    }
  });

  test('its OBS does what it is told', async () => {
    const { client, seen } = await demoClient(['obs.now']);
    const obs = () => {
      const state = readObs(seen.get('obs.now')?.v);
      assert.ok(state?.state === 'ready');
      return [state.record.active, state.stream.active, state.scene, state.record.halted, state.sounds.filter(sound => sound.muted).map(sound => sound.name).join()];
    };
    assert.deepEqual(obs(), [true, false, 'Game', false, 'Music']);
    for (const [id, value] of [['obs.setPause', true], ['obs.setMute', { name: 'Mic/Aux', muted: true }], ['obs.setMute', { name: 'Music', muted: false }]] as const) assert.deepEqual(await client.action(id, value), { ok: true });
    await settle();
    assert.deepEqual(obs(), [true, false, 'Game', true, 'Mic/Aux']);
    for (const [id, value] of [['obs.setRecord', false], ['obs.setStream', true], ['obs.setScene', 'Camera']] as const) assert.deepEqual(await client.action(id, value), { ok: true });
    await settle();
    assert.deepEqual(obs(), [false, true, 'Camera', false, 'Mic/Aux']);
    assert.equal((await client.action('obs.setPause', true)).ok, false, 'nothing is recorded');
    assert.equal((await client.action('obs.setMute', { name: 'nope', muted: true })).ok, false);
    assert.equal((await client.action('obs.setScene', 'nope')).ok, false);
    assert.equal((await client.action('obs.setStream', 'yes')).ok, false);
  });

  test('the apps of the demo dashboard are on its list, each with a picture of its own', () => {
    const ids: string[] = DEMO_APPS.map(app => app.id);
    for (const widget of DEMO_DASHBOARD.pages.flatMap(page => page.widgets).filter(w => w.kind === 'apps')) {
      for (const id of widget.config!.apps as string[]) assert.ok(ids.includes(id), `${widget.id}: ${id}`);
    }
    const apps = readApps(demoApps('apps.list'))!;
    assert.equal(new Set(apps.map(app => app.icon)).size, ids.length);
    for (const app of apps) assert.ok(demoAppShapes(app.icon)!.length > 1, app.name);
    for (const { picture } of DEMO_APPS) assert.match(decodeURIComponent(demoAppImage(picture)), /^data:image\/svg\+xml,<svg .*<\/svg>$/);
    for (const other of [null, '3f2a', 'demo:', 'demo:toString']) assert.equal(demoAppShapes(other), undefined);
  });

  test('the client connects to it and gets the values it watches', async () => {
    const { client, seen } = await demoClient(['cpu.usage', 'audio.device']);

    assert.deepEqual(client.getState(), { status: 'connected', server: 'demo' });
    assert.equal(typeof seen.get('cpu.usage')?.v, 'number');
    assert.deepEqual(seen.get('audio.device')?.v, { id: 'speakers', name: 'Speakers' });
  });

  test('a subscribed reading comes with its last minute', async () => {
    const { client } = await demoClient(['cpu.usage', 'audio.volume']);

    await until(() => client.history('cpu.usage').length >= 60);
    const history = client.history('cpu.usage');
    assert.ok(history.length >= 60, `only ${history.length} points`);
    assert.ok(DEMO_HISTORY_KEYS.includes('cpu.usage'));
    assert.equal(client.history('audio.volume').length <= 2, true);
  });

  test('values change as time goes on, and only changes are sent', async () => {
    let now = T0;
    const hub = new DemoHub({ now: () => now, tickMs: 10 });
    const messages: Record<string, DataValue>[] = [];
    hub.on('Data', (message: { values: Record<string, DataValue> }) => messages.push(message.values));
    await hub.start();
    await hub.invoke('Subscribe', ['cpu.usage', 'ram.total']);
    await settle(30);

    assert.deepEqual(Object.keys(messages[0]).sort(), ['cpu.usage', 'ram.total']);
    assert.equal(messages.length, 1, 'nothing changed while the time stood still');

    const before = messages[0]['cpu.usage'].v;
    for (let i = 1; i < 10 && messages.length === 1; i++) {
      now = T0 + i * 1000;
      await settle(20);
    }
    assert.equal(messages.length, 2);
    assert.deepEqual(Object.keys(messages[1]), ['cpu.usage']);
    assert.notEqual(messages[1]['cpu.usage'].v, before);
    await hub.stop();
  });

  test('audio actions change the values the widgets show', async () => {
    const { client, seen } = await demoClient(['audio.volume', 'audio.muted', 'audio.device']);

    assert.deepEqual(await client.action('audio.setVolume', 72.4), { ok: true });
    assert.deepEqual(await client.action('audio.toggleMute'), { ok: true });
    assert.deepEqual(await client.action('audio.setDefaultDevice', 'headphones'), { ok: true });
    await settle(20);

    assert.equal(seen.get('audio.volume')?.v, 72);
    assert.equal(seen.get('audio.muted')?.v, true);
    assert.deepEqual(seen.get('audio.device')?.v as JsonValue, { id: 'headphones', name: 'Headphones' });
  });

  test('microphone actions change the values the widgets show', async () => {
    const { client, seen } = await demoClient(['mic.volume', 'mic.muted', 'mic.device', 'mic.devices']);

    assert.deepEqual(await client.action('mic.setVolume', 55.5), { ok: true });
    assert.deepEqual(await client.action('mic.setMute', true), { ok: true });
    assert.deepEqual(await client.action('mic.setDefaultDevice', 'headset'), { ok: true });
    await settle(20);

    assert.equal(seen.get('mic.volume')?.v, 56);
    assert.equal(seen.get('mic.muted')?.v, true);
    assert.deepEqual(seen.get('mic.device')?.v as JsonValue, { id: 'headset', name: 'Headset microphone' });
    assert.equal((seen.get('mic.devices')?.v as JsonValue[]).length, 2);

    assert.deepEqual(await client.action('mic.toggleMute'), { ok: true });
    await settle(20);
    assert.equal(seen.get('mic.muted')?.v, false);
    assert.equal((await client.action('mic.setDefaultDevice', 'speakers')).code, 'invalidArguments', 'an output is no microphone');
    assert.equal((await client.action('mic.setMute', 'yes')).code, 'invalidArguments');
  });

  test('the music player plays, pauses and skips', async () => {
    let now = T0;
    const { client, seen } = await demoClient(['media.now'], new DemoHub({ now: () => now, tickMs: 10 }));
    const media = () => seen.get('media.now')?.v as { title: string; playing: boolean; position: number; art: string | null };
    const first = media();
    assert.equal(first.playing, true);

    assert.deepEqual(await client.action('media.playPause'), { ok: true });
    await settle(20);
    assert.equal(media().playing, false);
    now += 30_000;
    await settle(20);
    assert.equal(media().position, first.position, 'paused, the time stands');

    assert.deepEqual(await client.action('media.next'), { ok: true });
    await settle(20);
    assert.notEqual(media().title, first.title);
    assert.equal(media().position, 0);
    assert.equal(media().playing, false, 'skipping keeps it paused');

    assert.deepEqual(await client.action('media.prev'), { ok: true });
    await settle(20);
    assert.equal(media().title, first.title, 'at the start of a track, previous goes back a track');

    assert.deepEqual(await client.action('media.seek', 100), { ok: true });
    await settle(20);
    assert.equal(media().position, 100);
    assert.equal((await client.action('media.seek', -3)).code, 'invalidArguments');
  });

  test('the music: another app chosen, and its own volume', async () => {
    const { client, seen } = await demoClient(['media.now'], new DemoHub({ now: () => T0, tickMs: 10 }));
    const media = () => seen.get('media.now')?.v as { title: string; auto: boolean; volume: number };

    assert.deepEqual(await client.action('media.setSource', 'Browser'), { ok: true });
    assert.deepEqual(await client.action('media.setVolume', 45), { ok: true });
    await settle(20);
    assert.deepEqual([media().title, media().auto, media().volume], ['Night Shift Radio, live', false, 45]);

    assert.deepEqual(await client.action('media.setSource', 'auto'), { ok: true });
    await settle(20);
    assert.equal(media().auto, true);
    assert.equal((await client.action('media.setSource', 'Nope.exe')).code, 'invalidArguments');
    assert.equal((await client.action('media.setVolume', 'loud')).code, 'invalidArguments');
  });

  test('wrong values and unknown actions are refused, as by the server', async () => {
    const { client } = await demoClient([]);

    assert.equal((await client.action('audio.setVolume', 'loud')).code, 'invalidArguments');
    assert.equal((await client.action('audio.setDefaultDevice', 'nope')).code, 'invalidArguments');
    assert.equal((await client.action('system.shutdown')).code, 'unknownAction');
  });

  test('pausing the app closes it; coming back starts again', async () => {
    const { client } = await demoClient(['cpu.usage']);

    client.pause();
    assert.equal(client.getState().status, 'paused');
    client.start();
    await settle(20);
    assert.equal(client.getState().status, 'connected');
  });
});

describe('demo dashboard', () => {
  test('has only known widgets, set up right, and every one fits on its page', () => {
    for (const page of DEMO_DASHBOARD.pages) {
      for (const widget of page.widgets) {
        assert.ok(findWidgetKind(widget.kind), `unknown kind ${widget.kind}`);
        assert.deepEqual(widgetProblems(widget), [], widget.id);
      }
      assert.deepEqual(layoutGrid(page.widgets, DEMO_DASHBOARD.columns, DEMO_DASHBOARD.rows).hidden, [], page.id);
    }
  });

  test('fills its pages, and shows nothing twice on any of them', () => {
    for (const page of DEMO_DASHBOARD.pages) {
      const cells = page.widgets.reduce((sum, { position: p }) => sum + p!.rowSpan * p!.columnSpan, 0);
      assert.equal(cells, DEMO_DASHBOARD.rows * DEMO_DASHBOARD.columns, page.id);
      // A calendar as a month and as a list, and buttons for other apps or shortcuts, are not the same.
      const shown = page.widgets.map(w => JSON.stringify([w.kind, w.bind.value, w.config?.look, w.config?.apps, w.config?.shortcuts]));
      assert.equal(new Set(shown).size, shown.length, page.id);
    }
  });

  test('shows every kind of widget but the plain buttons', () => {
    const shown = new Set(DEMO_DASHBOARD.pages.flatMap(page => page.widgets.map(widget => widget.kind)));
    assert.deepEqual(WidgetKinds.map(k => k.kind).filter(kind => !shown.has(kind)), ['buttons', 'swap']);
  });
});

describe('DemoHub on the simulated server', () => {

  /** A hub on the server, subscribed to the keys, with every Data message it sent. */
  async function hubOn(server: SimulatedServer, keys: string[]) {
    const hub = new DemoHub({ now: () => T0, tickMs: 10_000, server });
    hubs.push(hub);
    const data: DataMessage[] = [];
    let dashboardsChanged = 0;
    hub.on('Data', (message: DataMessage) => data.push(message));
    hub.on('DashboardsChanged', () => dashboardsChanged++);
    await hub.start();
    await hub.invoke('Subscribe', keys);
    await settle();
    return { hub, data, dashboardsChanged: () => dashboardsChanged };
  }

  test('an audio action changes the server audio, and another hub sends it at once', async () => {
    const server = new SimulatedServer();
    const panel = await hubOn(server, ['audio.volume']);
    const phone = await hubOn(server, ['audio.volume']);

    assert.deepEqual(await panel.hub.invoke('Action', 'audio.setVolume', { value: 70 }), { ok: true });
    await settle();

    assert.equal(server.audio().volume, 70);
    assert.equal(phone.data.at(-1)?.values['audio.volume']?.v, 70);
    await panel.hub.stop();
    await phone.hub.stop();
  });

  test('levels come from the saved dashboards', async () => {
    const server = new SimulatedServer();
    const widget = { id: 'busy', kind: 'value', bind: { value: 'cpu.usage' }, config: { warning: 0 } };
    server.save({ ...structuredClone(DEMO_DASHBOARD), id: 'mine', name: 'Mine', pages: [{ id: 'p', name: 'P', widgets: [widget] }] });

    const { hub, data } = await hubOn(server, ['cpu.usage']);

    assert.equal(data.at(-1)?.values['cpu.usage']?.w?.['mine/busy'], 'warning');
    await hub.stop();
  });

  test('Hello answers with the version it is given', async () => {
    const hub = new DemoHub({ version: '0.1.0' });
    hubs.push(hub);

    const welcome = await hub.invoke<{ server: string }>('Hello', {});

    assert.equal(welcome.server, '0.1.0');
  });

  test('a saved dashboard or a new phone dashboard is a DashboardsChanged; not after stop', async () => {
    const server = new SimulatedServer();
    const { hub, dashboardsChanged } = await hubOn(server, []);

    server.save({ ...structuredClone(DEMO_DASHBOARD), id: 'mine', name: 'Mine' });
    server.setPhoneDashboard('mine');
    assert.equal(dashboardsChanged(), 2);

    await hub.stop();
    server.setPhoneDashboard('demo');
    assert.equal(dashboardsChanged(), 2);
  });
});

describe('two editors on the simulation', () => {
  test('editors in two tabs on different dashboards do not answer each other forever', async () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    const a: { onmessage: ((event: { data: unknown }) => void) | null; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: m => void setTimeout(() => b.onmessage?.({ data: m }), 1) };
    const b: typeof a = { onmessage: null, postMessage: m => void setTimeout(() => a.onmessage?.({ data: m }), 1) };
    const serverA = new SimulatedServer({ store, channel: a });
    const serverB = new SimulatedServer({ store, channel: b });
    serverA.save({ ...structuredClone(DEMO_DASHBOARD), id: 'other', name: 'Other' });
    await settle();
    let gets = 0;
    // Each tab's editor opens its dashboard again on DashboardsChanged, as EditorPage does.
    for (const [server, open] of [[serverA, 'demo'], [serverB, 'other']] as const) {
      const hub = new DemoHub({ server, tickMs: 10_000, phoneEvents: false });
      hubs.push(hub);
      hub.on('DashboardsChanged', () => {
        gets++;
        simulatedAnswer(server, 'GET', `/api/dashboards/${open}`, undefined, { version: '0.1.0' });
      });
      await hub.start();
      simulatedAnswer(server, 'GET', `/api/dashboards/${open}`, undefined, { version: '0.1.0' });
    }

    await settle(50);

    assert.ok(gets <= 2, `the editors reloaded ${gets} times`);
  });
});

describe('the demo network', () => {
  test('the catalog has the speeds in bit/s and the card', () => {
    const key = (k: string) => DEMO_CATALOG.keys.find(c => c.key === k);
    assert.equal(key('net.down')?.unit, 'bit/s');
    assert.equal(key('net.up')?.unit, 'bit/s');
    assert.equal(key('net.adapter')?.type, 'string');
    assert.ok(DEMO_HISTORY_KEYS.includes('net.down') && DEMO_HISTORY_KEYS.includes('net.up'));
  });

  test('a calm line with a download burst every minute', () => {
    const minute = Array.from({ length: 60 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    const down = minute.map(v => v['net.down'] as number);
    const up = minute.map(v => v['net.up'] as number);
    for (const n of [...down, ...up]) assert.ok(Number.isInteger(n) && n >= 0, String(n));
    assert.ok(down.some(n => n > 50_000_000), 'a burst above 50 Mb/s');
    assert.ok(down.some(n => n < 10_000_000), 'calm below 10 Mb/s');
    assert.equal(minute[0]['net.adapter'], 'Ethernet');
  });

  test('the dashboard has a System page with the chart', () => {
    const page = DEMO_DASHBOARD.pages.find(p => p.id === 'net');
    assert.equal(page?.name, 'System');
    const chart = page?.widgets.find(w => w.id === 'network');
    assert.equal(chart?.kind, 'chart');
    assert.deepEqual(chart?.bind, { value: 'net.down', detail1: 'net.up' });
    assert.deepEqual(chart?.position, { row: 0, column: 0, rowSpan: 2, columnSpan: 4 });
    assert.deepEqual(widgetProblems(chart!), []);
  });

  test('a ping of about 20 ms with a slow stretch every minute, on demand, shown under the chart with its loss', () => {
    const key = (k: string) => DEMO_CATALOG.keys.find(c => c.key === k);
    assert.equal(key('net.ping.time')?.unit, 'ms');
    assert.equal(key('net.ping.time')?.cost, 'onDemand');
    assert.equal(key('net.ping.loss')?.unit, '%');
    assert.equal(key('net.ping.host')?.type, 'string');
    assert.ok(DEMO_HISTORY_KEYS.includes('net.ping.time'));

    const minute = Array.from({ length: 60 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    const times = minute.map(v => v['net.ping.time'] as number);
    for (const n of times) assert.ok(Number.isInteger(n) && n > 0, String(n));
    assert.ok(times.filter(n => n < 40).length >= 50, 'mostly quick');
    assert.ok(times.some(n => n > 100), 'a slow stretch for the chart and the levels');
    assert.equal(minute[0]['net.ping.host'], '1.1.1.1');

    const ping = DEMO_DASHBOARD.pages.find(p => p.id === 'net')?.widgets.find(w => w.id === 'ping');
    assert.deepEqual(ping?.bind, { value: 'net.ping.time', detail1: 'net.ping.loss' });
    assert.deepEqual(ping?.position, { row: 2, column: 0, rowSpan: 2, columnSpan: 2 });
    assert.deepEqual(widgetProblems(ping!), []);
  });
});

describe('the demo disk', () => {
  test('the catalog has drive C: with its space and activity', () => {
    const key = (k: string) => DEMO_CATALOG.keys.find(c => c.key === k);
    assert.equal(key('disk.c.usage')?.unit, '%');
    assert.equal(key('disk.c.used')?.maxKey, 'disk.c.total');
    assert.equal(key('disk.c.free')?.unit, 'B');
    assert.equal(key('disk.c.total')?.constant, true);
    assert.equal(key('disk.c.name')?.type, 'string');
    assert.equal(key('disk.c.read')?.unit, 'B/s');
    assert.equal(key('disk.c.write')?.unit, 'B/s');
    assert.equal(key('disk.c.active')?.unit, '%');
    for (const k of ['disk.c.active', 'disk.c.read', 'disk.c.write']) assert.ok(DEMO_HISTORY_KEYS.includes(k), k);
  });

  test('values that add up', () => {
    const minute = Array.from({ length: 60 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    for (const v of minute) {
      assert.equal(v['disk.c.name'], 'Windows');
      assert.equal((v['disk.c.used'] as number) + (v['disk.c.free'] as number), v['disk.c.total']);
      const usage = v['disk.c.usage'] as number;
      const active = v['disk.c.active'] as number;
      assert.ok(usage >= 0 && usage <= 100 && active >= 0 && active <= 100, String([usage, active]));
      for (const k of ['disk.c.read', 'disk.c.write']) assert.ok(Number.isInteger(v[k]) && (v[k] as number) >= 0, k);
    }
    assert.ok(minute.some(v => (v['disk.c.active'] as number) > 30), 'busy now and then');
  });
});

describe('the demo CPU fan', () => {
  test('in rpm, with a minute of history, faster when the CPU is busier and never stopped', () => {
    assert.equal(DEMO_CATALOG.keys.find(c => c.key === 'cpu.fan')?.unit, 'rpm');
    assert.ok(DEMO_HISTORY_KEYS.includes('cpu.fan'));
    const minute = Array.from({ length: 90 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    for (const v of minute) assert.ok(Number.isInteger(v['cpu.fan']) && (v['cpu.fan'] as number) > 500 && (v['cpu.fan'] as number) < 2500, String(v['cpu.fan']));
    const busiest = minute.reduce((a, b) => ((a['cpu.usage'] as number) > (b['cpu.usage'] as number) ? a : b));
    const calmest = minute.reduce((a, b) => ((a['cpu.usage'] as number) < (b['cpu.usage'] as number) ? a : b));
    assert.ok((busiest['cpu.fan'] as number) > (calmest['cpu.fan'] as number));
  });
});

describe('the demo CPU power', () => {
  test('in watts, with a minute of history, more when the CPU is busier', () => {
    assert.equal(DEMO_CATALOG.keys.find(c => c.key === 'cpu.power')?.unit, 'W');
    assert.ok(DEMO_HISTORY_KEYS.includes('cpu.power'));
    const minute = Array.from({ length: 90 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    for (const v of minute) assert.ok(Number.isInteger(v['cpu.power']) && (v['cpu.power'] as number) > 0 && (v['cpu.power'] as number) < 200, String(v['cpu.power']));
    const busiest = minute.reduce((a, b) => ((a['cpu.usage'] as number) > (b['cpu.usage'] as number) ? a : b));
    const calmest = minute.reduce((a, b) => ((a['cpu.usage'] as number) < (b['cpu.usage'] as number) ? a : b));
    assert.ok((busiest['cpu.power'] as number) > (calmest['cpu.power'] as number));
  });
});

describe('the demo GPU power and fan', () => {
  test('the catalog has the power in watts and the fan in rpm and percent, with a minute of history', () => {
    const key = (k: string) => DEMO_CATALOG.keys.find(c => c.key === k);
    assert.equal(key('gpu.0.power')?.unit, 'W');
    assert.equal(key('gpu.0.fan.rpm')?.unit, 'rpm');
    assert.equal(key('gpu.0.fan.percent')?.unit, '%');
    for (const k of ['gpu.0.power', 'gpu.0.fan.rpm', 'gpu.0.fan.percent']) assert.ok(DEMO_HISTORY_KEYS.includes(k), k);
  });

  test('more power when the GPU is busier; the fan stops while it is calm and spins up under load', () => {
    const minutes = Array.from({ length: 180 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    for (const v of minutes) {
      const [watts, rpm, percent] = ['gpu.0.power', 'gpu.0.fan.rpm', 'gpu.0.fan.percent'].map(k => v[k] as number);
      assert.ok(Number.isInteger(watts) && watts > 0 && watts < 200, String(watts));
      assert.ok(Number.isInteger(rpm) && rpm >= 0 && rpm < 3500, String(rpm));
      assert.ok(Number.isInteger(percent) && percent >= 0 && percent <= 100, String(percent));
      assert.equal(rpm === 0, percent === 0, 'a stopped fan is 0 in both');
    }
    const busiest = minutes.reduce((a, b) => ((a['gpu.0.usage'] as number) > (b['gpu.0.usage'] as number) ? a : b));
    const calmest = minutes.reduce((a, b) => ((a['gpu.0.usage'] as number) < (b['gpu.0.usage'] as number) ? a : b));
    assert.ok((busiest['gpu.0.power'] as number) > (calmest['gpu.0.power'] as number));
    assert.equal(calmest['gpu.0.fan.rpm'], 0, 'stopped while calm');
    assert.ok((busiest['gpu.0.fan.rpm'] as number) > 0, 'spinning under load');
  });
});

describe('the demo video memory', () => {
  test('the catalog has the memory of the demo GPU up to its total', () => {
    const key = (k: string) => DEMO_CATALOG.keys.find(c => c.key === k);
    assert.equal(key('gpu.0.memory.usage')?.unit, '%');
    assert.equal(key('gpu.0.memory.used')?.maxKey, 'gpu.0.memory.total');
    assert.equal(key('gpu.0.memory.total')?.constant, true);
    for (const k of ['gpu.0.memory.usage', 'gpu.0.memory.used']) assert.ok(DEMO_HISTORY_KEYS.includes(k), k);
  });

  test('more memory in use when the GPU is busier', () => {
    const minute = Array.from({ length: 60 }, (_, i) => demoValues(1_800_000_000 + i, initialAudio()));
    for (const v of minute) {
      const used = v['gpu.0.memory.used'] as number;
      assert.equal(v['gpu.0.memory.total'], 8 * 1024 ** 3);
      assert.ok(Number.isInteger(used) && used > 0 && used < (v['gpu.0.memory.total'] as number), String(used));
      assert.equal(v['gpu.0.memory.usage'], Math.round((used * 100) / (v['gpu.0.memory.total'] as number)));
    }
    const busiest = minute.reduce((a, b) => ((a['gpu.0.usage'] as number) > (b['gpu.0.usage'] as number) ? a : b));
    const calmest = minute.reduce((a, b) => ((a['gpu.0.usage'] as number) < (b['gpu.0.usage'] as number) ? a : b));
    assert.ok((busiest['gpu.0.memory.used'] as number) > (calmest['gpu.0.memory.used'] as number));
  });
});
