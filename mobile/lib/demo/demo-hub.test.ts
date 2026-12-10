/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { DeskClient } from '../protocol/client.ts';
import type { DataValue, JsonValue } from '../protocol/types';
import { layoutGrid } from '../grid-layout.ts';
import { findWidgetKind, widgetProblems } from '../protocol/widget-kinds.ts';
import { DEMO_CATALOG, DEMO_DASHBOARD, DEMO_HISTORY_KEYS, DEMO_URL, demoDataValue, demoValues, initialAudio } from './demo-data.ts';
import { DemoHub } from './demo-hub.ts';

// Run with: npm test

const settle = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
const T0 = 1_800_000_000_000;

let client: DeskClient | undefined;

afterEach(() => {
  client?.pause();
  client = undefined;
});

/** A client on the demo, watching the keys; what each key last got. */
async function demoClient(keys: string[], hub = new DemoHub({ now: () => T0, tickMs: 10 })) {
  client = new DeskClient({ url: DEMO_URL, device: 'test phone', token: () => 'demo', createHub: () => hub });
  for (const key of keys) client.watch(key, () => {});
  client.start();
  await settle(20);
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
          if (slot === 'set') {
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
    assert.deepEqual(demoDataValue('cpu.usage', 80), { v: 80, w: { 'demo/cpu': 'warning', 'demo/cpu-chart': 'warning' } });
    assert.deepEqual(demoDataValue('cpu.usage', 95), { v: 95, w: { 'demo/cpu': 'critical', 'demo/cpu-chart': 'critical' } });
    assert.deepEqual(demoDataValue('audio.volume', 100), { v: 100 });
  });
});

describe('DemoHub', () => {
  test('the client connects to it and gets the values it watches', async () => {
    const { client, seen } = await demoClient(['cpu.usage', 'audio.device']);

    assert.deepEqual(client.getState(), { status: 'connected', server: 'demo' });
    assert.equal(typeof seen.get('cpu.usage')?.v, 'number');
    assert.deepEqual(seen.get('audio.device')?.v, { id: 'speakers', name: 'Speakers' });
  });

  test('a subscribed reading comes with its last minute', async () => {
    const { client } = await demoClient(['cpu.usage', 'audio.volume']);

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
});
