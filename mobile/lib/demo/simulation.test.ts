/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { Dashboard } from '../protocol/types';
import { DEMO_DASHBOARD, initialAudio } from './demo-data.ts';
import { SIMULATION_START, SimulatedServer, checkDashboard, type Channel, type KeyValueStore, type SimulationChange } from './simulation.ts';

// Run with: npm test

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: key => void data.delete(key),
  };
}

/** Two channels that deliver to each other (like two tabs on one BroadcastChannel), synchronously. */
function linkedChannels(): [Channel & { sent: unknown[] }, Channel & { sent: unknown[] }] {
  const a: Channel & { sent: unknown[] } = { sent: [], onmessage: null, postMessage: message => (a.sent.push(message), b.onmessage?.({ data: message })) };
  const b: Channel & { sent: unknown[] } = { sent: [], onmessage: null, postMessage: message => (b.sent.push(message), a.onmessage?.({ data: message })) };
  return [a, b];
}

const mine = (changes: Partial<Dashboard> = {}): Dashboard => ({ ...structuredClone(DEMO_DASHBOARD), id: 'mine', name: 'Mine', ...changes });

describe('SimulatedServer', () => {
  test('starts from the seed', () => {
    const server = new SimulatedServer({ store: memoryStore() });

    assert.deepEqual(server.dashboards(), [SIMULATION_START]);
    assert.equal(server.phoneDashboardId(), 'demo');
    assert.deepEqual(server.audio(), initialAudio());
  });

  test('saves, lists and persists', () => {
    const store = memoryStore();
    const server = new SimulatedServer({ store });

    assert.deepEqual(server.save(mine()), { created: true });
    assert.deepEqual(
      new SimulatedServer({ store }).dashboards().map(d => d.id),
      ['demo', 'mine'],
    );
    assert.deepEqual(server.save(mine({ name: 'Mine again' })), { created: false });
    assert.equal(server.dashboard('mine')?.name, 'Mine again');
  });

  test('keeps the head widgets with their config', () => {
    const server = new SimulatedServer({ store: memoryStore() });

    const head = [{ kind: 'clock', config: { format: '12h' } }, { kind: 'battery' }];

    server.save(mine({ head }));

    assert.deepEqual(server.dashboard('mine')?.head, head);
  });

  test('refuses what the editor could not save, and stores nothing', () => {
    const store = memoryStore();
    const server = new SimulatedServer({ store });
    const widget = DEMO_DASHBOARD.pages[0].widgets[0];

    for (const bad of [
      mine({ id: 'Bad Id' }),
      mine({ name: '' }),
      mine({ pages: [{ id: 'p', name: 'P', widgets: [{ ...widget, position: { row: 0, column: 4, rowSpan: 1, columnSpan: 1 } }] }] }),
      mine({
        pages: [
          {
            id: 'p',
            name: 'P',
            widgets: [
              { ...widget, id: 'a', position: { row: 0, column: 0, rowSpan: 2, columnSpan: 2 } },
              { ...widget, id: 'b', position: { row: 1, column: 1, rowSpan: 1, columnSpan: 1 } },
            ],
          },
        ],
      }),
    ]) {
      const result = server.save(bad);
      assert.ok('problems' in result && result.problems.length === 1, `one problem for ${JSON.stringify(bad).slice(0, 60)}: ${JSON.stringify(result)}`);
    }
    assert.deepEqual(server.dashboards().map(d => d.id), ['demo']);
    assert.equal(store.data.size, 0);
  });

  test('the phone follows the chosen dashboard, and the first when it goes', () => {
    const server = new SimulatedServer({ store: memoryStore() });
    server.save(mine());

    server.setPhoneDashboard('mine');
    assert.equal(server.phoneDashboardId(), 'mine');

    assert.equal(server.remove('mine'), true);
    assert.equal(server.phoneDashboardId(), 'demo');

    assert.equal(server.remove('demo'), true);
    assert.deepEqual(server.dashboards(), []);
    assert.equal(server.phoneDashboardId(), undefined);
    assert.equal(server.remove('demo'), false);
  });

  test('bad stored data: starts from the seed', () => {
    for (const stored of ['not json', '{"version":1}', '{"version":1,"dashboards":"x","audio":{}}']) {
      const server = new SimulatedServer({ store: memoryStore({ 'deskdash.simulation': stored }) });
      assert.deepEqual(server.dashboards(), [SIMULATION_START], stored);
      assert.deepEqual(server.audio(), initialAudio(), stored);
    }
  });

  test('stored data from before the microphone: kept, with the microphone as at the start', () => {
    const stored = JSON.stringify({ version: 1, dashboards: [SIMULATION_START], audio: { volume: 60, muted: true, device: 'headphones' } });
    const server = new SimulatedServer({ store: memoryStore({ 'deskdash.simulation': stored }) });

    assert.deepEqual(server.audio(), { ...initialAudio(), volume: 60, muted: true, device: 'headphones' });
  });

  test('stored data from before the music player, of its one-app shape, or with a track the demo does not have: the player as at the start', () => {
    for (const media of [undefined, { track: 1, playing: true, at: 0 }, { track: 9, playing: true, at: 0 }, { track: 1, playing: 'yes', at: 0 }]) {
      const audio = { ...initialAudio(), volume: 60, media };
      const server = new SimulatedServer({ store: memoryStore({ 'deskdash.simulation': JSON.stringify({ version: 1, dashboards: [SIMULATION_START], audio }) }) });

      assert.deepEqual(server.audio(), { ...initialAudio(), volume: 60 }, JSON.stringify(media));
    }
  });

  test('a stored microphone that is not one of the demo ones: the microphone as at the start, the rest kept', () => {
    for (const mic of [{ volume: 50, muted: false, device: 'speakers' }, null, { volume: 50 }]) {
      const audio = { volume: 60, muted: true, device: 'headphones', mic };
      const stored = JSON.stringify({ version: 1, dashboards: [SIMULATION_START, mine()], audio });
      const server = new SimulatedServer({ store: memoryStore({ 'deskdash.simulation': stored }) });

      assert.deepEqual(server.audio(), { ...initialAudio(), volume: 60, muted: true, device: 'headphones' }, JSON.stringify(mic));
      assert.deepEqual(server.dashboards().map(d => d.id), ['demo', 'mine'], 'the dashboards are not lost');
    }
  });

  test('a store that throws: works in memory', () => {
    const store: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    const server = new SimulatedServer({ store });

    server.save(mine());

    assert.deepEqual(server.dashboards().map(d => d.id), ['demo', 'mine']);
  });

  test('reset: back to the seed, and every listener hears it', () => {
    const server = new SimulatedServer({ store: memoryStore() });
    server.save(mine());
    server.setPhoneDashboard('mine');
    server.setAudio({ ...initialAudio(), volume: 90 });
    const heard: SimulationChange[] = [];
    server.onChange(change => heard.push(change));

    server.reset();

    assert.deepEqual(server.dashboards(), [SIMULATION_START]);
    assert.deepEqual(server.audio(), initialAudio());
    assert.equal(server.phoneDashboardId(), 'demo');
    assert.deepEqual([...heard].sort(), ['audio', 'dashboards', 'phone']);
  });

  test('two tabs: a change reaches the other once, without echo', () => {
    const store = memoryStore();
    const [channelA, channelB] = linkedChannels();
    const a = new SimulatedServer({ store, channel: channelA });
    const b = new SimulatedServer({ store, channel: channelB });
    const heardA: SimulationChange[] = [];
    const heardB: SimulationChange[] = [];
    a.onChange(change => heardA.push(change));
    b.onChange(change => heardB.push(change));

    a.setAudio({ ...initialAudio(), volume: 70 });

    assert.deepEqual(heardA, ['audio']);
    assert.deepEqual(heardB, ['audio']);
    assert.equal(b.audio().volume, 70);
    assert.equal(channelA.sent.length, 1);
    assert.equal(channelB.sent.length, 0);
  });

  test('a listener can stop listening', () => {
    const server = new SimulatedServer({ store: memoryStore() });
    const heard: SimulationChange[] = [];
    const stop = server.onChange(change => heard.push(change));

    stop();
    server.setPhoneDashboard('demo');

    assert.deepEqual(heard, []);
  });
});

describe('SimulatedServer.phoneDashboard', () => {
  test('the dashboard the phone shows, or none when there are no dashboards', () => {
    const server = new SimulatedServer({ store: memoryStore() });
    server.save(mine());
    server.setPhoneDashboard('mine');

    assert.equal(server.phoneDashboard()?.name, 'Mine');

    server.remove('mine');
    server.remove('demo');
    assert.equal(server.phoneDashboard(), undefined);
  });
});

describe('SimulatedServer without storage', () => {
  test('two tabs still share a change when localStorage throws', () => {
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    };
    const [channelA, channelB] = linkedChannels();
    const a = new SimulatedServer({ store: blocked, channel: channelA });
    const b = new SimulatedServer({ store: blocked, channel: channelB });

    a.save(mine());
    a.setPhoneDashboard('mine');

    assert.deepEqual(b.dashboards().map(d => d.id), ['demo', 'mine']);
    assert.equal(b.phoneDashboardId(), 'mine');
  });
});

describe('the simulation start dashboard', () => {
  test('its first page has two free rows at the bottom, without the music and with no gap in its place', () => {
    const [first] = new SimulatedServer({ store: memoryStore() }).dashboards()[0].pages;

    assert.equal(first.widgets.some(widget => widget.kind === 'media'), false);
    const cells = first.widgets.flatMap(({ position: p }) => Array.from({ length: p!.rowSpan * p!.columnSpan }, (_, i) => (p!.row + Math.floor(i / p!.columnSpan)) * DEMO_DASHBOARD.columns + p!.column + (i % p!.columnSpan)));
    assert.deepEqual(cells.sort((a, b) => a - b), Array.from({ length: (DEMO_DASHBOARD.rows - 2) * DEMO_DASHBOARD.columns }, (_, i) => i));
  });

  test('leaves room for a 2 × 2 widget on its first page', () => {
    const [first] = new SimulatedServer({ store: memoryStore() }).dashboards()[0].pages;
    const taken = new Set<string>();
    for (const widget of first.widgets) {
      const p = widget.position!;
      for (let r = p.row; r < p.row + p.rowSpan; r++) for (let c = p.column; c < p.column + p.columnSpan; c++) taken.add(`${r},${c}`);
    }
    const fits = (row: number, column: number) => [0, 1].every(dr => [0, 1].every(dc => !taken.has(`${row + dr},${column + dc}`)));
    const rows = DEMO_DASHBOARD.rows;
    const columns = DEMO_DASHBOARD.columns;

    assert.ok(Array.from({ length: rows - 1 }, (_, r) => r).some(r => Array.from({ length: columns - 1 }, (_, c) => c).some(c => fits(r, c))));
    const dashboard = new SimulatedServer({ store: memoryStore() }).dashboards()[0];
    assert.deepEqual(checkDashboard(dashboard), []);
    assert.deepEqual(checkDashboard({ ...dashboard, coveredBottom: 20 }), []);
    assert.equal(checkDashboard({ ...dashboard, coveredBottom: 21 }).length, 1);
    assert.deepEqual(checkDashboard({ ...dashboard, coveredFrom: 30, coveredTo: 70 }), []);
    assert.equal(checkDashboard({ ...dashboard, coveredFrom: 70, coveredTo: 30 }).length, 1);
    assert.deepEqual(checkDashboard({ ...dashboard, coveredTo: 3, coveredAlso: [{ from: 97, to: 100 }] }), []);
    assert.equal(checkDashboard({ ...dashboard, coveredTo: 3, coveredAlso: [{ from: 97, to: 101 }] }).length, 1);
  });
});
