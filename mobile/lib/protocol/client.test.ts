/// <reference types="node" />
// Node types only here: the app itself runs in React Native, where they do not exist.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { DeskClient, PROTOCOL_VERSION, isDataKey, type HubLike } from './client.ts';
import type { ActionResult, DataMessage, HistoryMessage, MouseStep, WelcomeMessage } from './types';

// Run with: npm test (Node strips the types itself; no React Native here).

class FakeHub implements HubLike {
  readonly calls: { method: string; args: unknown[] }[] = [];
  /** Errors for the next start() calls, in order; undefined lets a start succeed. */
  readonly startErrors: (Error | undefined)[] = [];
  hello: WelcomeMessage | Error = { protocol: PROTOCOL_VERSION, server: '1.2.3' };
  actionResult: ActionResult = { ok: true };
  subscribeError: Error | undefined;
  connected = false;
  stops = 0;
  private readonly handlers = new Map<string, (...args: any[]) => void>();
  private readonly closeCallbacks: ((error?: Error) => void)[] = [];

  async start(): Promise<void> {
    this.calls.push({ method: 'start', args: [] });
    const error = this.startErrors.shift();
    if (error) throw error;
    this.connected = true;
  }

  async stop(): Promise<void> {
    this.stops++;
    if (this.connected) {
      this.connected = false;
      await Promise.resolve();
      this.closeCallbacks.forEach(callback => callback());
    }
  }

  async invoke<T>(method: string, ...args: unknown[]): Promise<T> {
    this.calls.push({ method, args });
    if (method === 'Hello') {
      if (this.hello instanceof Error) throw this.hello;
      return this.hello as T;
    }
    if (method === 'Subscribe' && this.subscribeError) throw this.subscribeError;
    if (method === 'Action' || method === 'Mouse') return this.actionResult as T;
    return undefined as T;
  }

  on(method: string, handler: (...args: any[]) => void): void {
    this.handlers.set(method.toLowerCase(), handler);
  }

  onclose(callback: (error?: Error) => void): void {
    this.closeCallbacks.push(callback);
  }

  /** The server sends a "Data" message. */
  send(message: DataMessage): void {
    this.handlers.get('data')!(message);
  }

  /** The server sends "History". */
  history(message: HistoryMessage): void {
    this.handlers.get('history')!(message);
  }

  /** The server sends "DashboardsChanged". */
  dashboardsChanged(): void {
    this.handlers.get('dashboardschanged')!();
  }

  /** The server sends "CatalogChanged". */
  catalogChanged(): void {
    this.handlers.get('catalogchanged')!();
  }

  /** The connection drops by itself (server restart, Wi-Fi off). */
  drop(): void {
    this.connected = false;
    this.closeCallbacks.forEach(callback => callback(new Error('WebSocket closed with status code: 1006')));
  }

  argsOf(method: string): unknown[][] {
    return this.calls.filter(c => c.method === method).map(c => c.args);
  }

  count(method: string): number {
    return this.argsOf(method).length;
  }
}

/** Lets promises and zero-delay timers (the batched Subscribe) run. */
const settle = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
/** Waits until it is so, however busy the computer is; gives up after two seconds, and the test says what is wrong. */
async function until(so: () => boolean) {
  for (const end = Date.now() + 2000; !so() && Date.now() < end; ) await settle();
}

let hub: FakeHub;
let client: DeskClient;

function createClient(): DeskClient {
  return new DeskClient({ url: 'http://pc:5267', device: 'test phone', createHub: () => hub, retryDelays: [20, 40] });
}

async function connected(): Promise<DeskClient> {
  client.start();
  await settle();
  assert.equal(client.getState().status, 'connected');
  return client;
}

beforeEach(() => {
  hub = new FakeHub();
  client = createClient();
});

afterEach(() => client.pause()); // stops the sample timer and retries


describe('connection', () => {
  test('connects to /hubs/desk and says Hello with the protocol version and device name', async () => {
    let hubUrl = '';
    client = new DeskClient({ url: 'http://pc:5267', device: 'test phone', createHub: url => ((hubUrl = url), hub) });

    await connected();

    assert.equal(hubUrl, 'http://pc:5267/hubs/desk');
    assert.deepEqual(hub.argsOf('Hello'), [[{ protocol: PROTOCOL_VERSION, device: 'test phone', token: null }]]);
    assert.deepEqual(client.getState(), { status: 'connected', server: '1.2.3' });
  });

  test("says the app's version in Hello when it has one", async () => {
    client = new DeskClient({ url: 'http://pc:5267', device: 'test phone', app: '0.1.0', createHub: () => hub });

    await connected();

    assert.deepEqual(hub.argsOf('Hello'), [[{ protocol: PROTOCOL_VERSION, device: 'test phone', token: null, app: '0.1.0' }]]);
  });

  test('state listeners hear every change', async () => {
    const seen: string[] = [];
    client.onStateChange(() => seen.push(client.getState().status));

    await connected();

    assert.deepEqual(seen, ['connecting', 'connected']);
  });

  test('only the first attempt is a plain "connecting"; the next ones are retries', async () => {
    hub.startErrors.push(new Error('Failed to fetch'));
    const seen: unknown[] = [];
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, retryDelays: [20] });
    client.onStateChange(() => {
      const state = client.getState();
      seen.push(state.status === 'connecting' ? `connecting${state.retry ? ' (retry)' : ''}` : state.status);
    });

    client.start();
    await settle(50);
    hub.drop();
    await settle(50);

    assert.deepEqual(seen, ['connecting', 'waiting', 'connecting (retry)', 'connected', 'waiting', 'connecting (retry)', 'connected']);
  });

  test('after a pause the first attempt is plain again', async () => {
    hub.startErrors.push(new Error('Failed to fetch'));
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, retryDelays: [1000] });
    client.start();
    await settle();
    assert.equal(client.getState().status, 'waiting');

    client.pause();
    client.start();

    assert.deepEqual(client.getState(), { status: 'connecting', retry: false });
  });

  test('a server that cannot be reached is tried again with growing waits', async () => {
    hub.startErrors.push(new Error('Failed to fetch'), new Error('Failed to fetch'));
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, retryDelays: [20, 200] });

    client.start();
    await settle();
    const waiting = client.getState();
    assert.equal(waiting.status, 'waiting');
    assert.equal(waiting.status === 'waiting' && waiting.error, 'Failed to fetch');

    await settle(50); // after the first wait (20 ms): tried again, failed again
    assert.equal(hub.count('start'), 2);
    await settle(50); // the second wait is 200 ms: not yet
    assert.equal(hub.count('start'), 2);
    await settle(200);
    assert.equal(hub.count('start'), 3);
    assert.equal(client.getState().status, 'connected');
  });

  test('a dropped connection comes back and subscribes every watched key again', async () => {
    client.watch('cpu.usage', () => {});
    client.watch('audio.volume', () => {});
    await connected();
    await settle();

    hub.drop();
    assert.equal(client.getState().status, 'waiting');
    await until(() => client.getState().status === 'connected' && hub.count('Subscribe') === 2);

    assert.equal(client.getState().status, 'connected');
    assert.equal(hub.count('Hello'), 2);
    assert.deepEqual(hub.argsOf('Subscribe'), [[['cpu.usage', 'audio.volume']], [['cpu.usage', 'audio.volume']]]);
  });

  test('a server that refuses the protocol is not asked again', async () => {
    hub.hello = new Error(
      "An unexpected error occurred invoking 'Hello' on the server. HubException: Protocol 1 is not supported; this server speaks protocol 2.",
    );

    client.start();
    await settle(60);

    assert.deepEqual(client.getState(), {
      status: 'refused',
      error: 'Protocol 1 is not supported; this server speaks protocol 2.',
    });
    assert.equal(hub.count('Hello'), 1);
    assert.equal(hub.connected, false);
  });

  test('a refusal that can pass by itself is tried again', async () => {
    client = new DeskClient({
      url: 'http://pc',
      device: 'd',
      createHub: () => hub,
      retryDelays: [20, 40],
      retryRefusal: error => error.startsWith('Browser access'),
    });
    hub.hello = new Error("An unexpected error occurred invoking 'Hello' on the server. HubException: Browser access is turned off in Settings.");

    client.start();
    await settle();
    const state = client.getState();
    assert.equal(state.status, 'waiting');
    assert.equal(state.status === 'waiting' && state.error, 'Browser access is turned off in Settings.');

    hub.hello = { protocol: PROTOCOL_VERSION, server: '1.2.3' };
    await settle(40);
    assert.equal(client.getState().status, 'connected');
  });

  test('Hello cut off on the way is tried again', async () => {
    hub.hello = new Error('Invocation canceled due to the underlying connection being closed.');

    client.start();
    await settle();

    assert.equal(client.getState().status, 'waiting');
    hub.hello = { protocol: PROTOCOL_VERSION, server: '1.2.3' };
    await settle(30);
    assert.equal(client.getState().status, 'connected');
  });

  test('pause closes the connection and stops retrying; start connects again at once', async () => {
    await connected();

    client.pause();
    await settle(60);
    assert.equal(client.getState().status, 'paused');
    assert.equal(hub.connected, false);
    assert.equal(hub.count('start'), 1);

    client.start();
    await settle();
    assert.equal(client.getState().status, 'connected');
    assert.equal(hub.count('start'), 2);
  });

  test('start while waiting tries at once instead of after the wait', async () => {
    hub.startErrors.push(new Error('Failed to fetch'));
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, retryDelays: [60_000] });
    client.start();
    await settle();
    assert.equal(client.getState().status, 'waiting');

    client.start();
    await settle();

    assert.equal(client.getState().status, 'connected');
    client.pause(); // no timer left behind
  });
});

describe('subscriptions', () => {
  test('keys watched in one render go to the server in one Subscribe, each key once', async () => {
    await connected();

    client.watch('cpu.usage', () => {});
    client.watch('cpu.usage', () => {});
    client.watch('ram.usage', () => {});
    await settle();

    assert.deepEqual(hub.argsOf('Subscribe'), [[['cpu.usage', 'ram.usage']]]);
  });

  test('a key is unsubscribed when its last watcher leaves', async () => {
    await connected();
    const first = client.watch('cpu.usage', () => {});
    const second = client.watch('cpu.usage', () => {});
    await settle();

    first();
    first(); // a second call changes nothing
    await settle();
    assert.equal(hub.count('Unsubscribe'), 0);

    second();
    await settle();
    assert.deepEqual(hub.argsOf('Unsubscribe'), [[['cpu.usage']]]);
  });

  test('switching pages sends one Unsubscribe and one Subscribe; a key on both pages stays', async () => {
    await connected();
    const page1 = ['cpu.usage', 'audio.volume'].map(key => client.watch(key, () => {}));
    await settle();

    page1.forEach(stop => stop());
    ['audio.volume', 'audio.muted'].map(key => client.watch(key, () => {}));
    await settle();

    assert.deepEqual(hub.argsOf('Unsubscribe'), [[['cpu.usage']]]);
    assert.deepEqual(hub.argsOf('Subscribe'), [[['cpu.usage', 'audio.volume']], [['audio.muted']]]);
  });

  test('keys watched before connecting are subscribed after Hello', async () => {
    client.watch('cpu.usage', () => {});

    await connected();
    await settle();

    const methods = hub.calls.map(c => c.method);
    assert.deepEqual(methods, ['start', 'Hello', 'Subscribe']);
  });

  test('an invalid key is never sent to the server', async () => {
    await connected();

    client.watch('CPU Usage', () => {});
    client.watch('audio.*', () => {});
    client.watch('cpu.usage', () => {});
    await settle();

    assert.deepEqual(hub.argsOf('Subscribe'), [[['cpu.usage']]]);
    assert.equal(isDataKey('gpu.0.temp'), true);
    assert.equal(isDataKey('audio.*'), false);
  });

  test('a refused Subscribe is tried again with the next change', async () => {
    await connected();
    hub.subscribeError = new Error("An unexpected error occurred invoking 'Subscribe' on the server. HubException: bad");
    const warn = console.warn;
    console.warn = () => {};
    try {
      client.watch('cpu.usage', () => {});
      await settle();
    } finally {
      console.warn = warn;
    }

    hub.subscribeError = undefined;
    client.watch('ram.usage', () => {});
    await settle();

    assert.deepEqual(hub.argsOf('Subscribe').at(-1), [['cpu.usage', 'ram.usage']]);
  });
});

describe('data', () => {
  test("knows how far the device's clock is from the PC's, by the nearest message of the connection", async () => {
    await connected();
    client.watch('cpu.usage', () => {});
    assert.equal(client.clockShift(), 0);
    const pc = Math.floor(Date.now() / 1000) - 100;
    hub.send({ ts: pc - 1, values: { 'cpu.usage': { v: 1 } } });
    hub.send({ ts: pc, values: { 'cpu.usage': { v: 2 } } });
    hub.send({ ts: pc - 1, values: { 'cpu.usage': { v: 3 } } });
    assert.ok(client.clockShift() >= 100_000 && client.clockShift() < 102_000, String(client.clockShift()));
  });

  test('a value reaches only the watchers of its key', async () => {
    await connected();
    let cpuCalls = 0;
    let ramCalls = 0;
    client.watch('cpu.usage', () => cpuCalls++);
    client.watch('ram.usage', () => ramCalls++);

    hub.send({ ts: 100, values: { 'cpu.usage': { v: 34.2, w: { 'pc/cpu': 'warning' } } } });

    assert.equal(cpuCalls, 1);
    assert.equal(ramCalls, 0);
    assert.deepEqual(client.get('cpu.usage'), { v: 34.2, w: { 'pc/cpu': 'warning' } });
    assert.equal(client.get('ram.usage'), undefined);
  });

  test('a value of a key nobody watches is dropped', async () => {
    await connected();

    hub.send({ ts: 100, values: { 'cpu.usage': { v: 1 } } });

    assert.equal(client.get('cpu.usage'), undefined);
  });

  test('history keeps the last readings of numbers, oldest first, in phone time', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, historySize: 3, sampleMs: 60_000 });
    await connected();
    client.watch('cpu.usage', () => {});
    client.watch('audio.device', () => {});
    const before = Date.now() / 1000;

    for (let i = 1; i <= 5; i++) hub.send({ ts: i, values: { 'cpu.usage': { v: i * 10 } } });
    hub.send({ ts: 9, values: { 'audio.device': { v: { id: 'a', name: 'Speakers' } } } });

    const history = client.history('cpu.usage');
    assert.deepEqual(history.map(p => p.v), [30, 40, 50]);
    assert.ok(history.every(p => p.t >= before && p.t <= Date.now() / 1000));
    assert.deepEqual(client.history('audio.device'), []);
  });

  test('history is kept by time: two readings a second still fill the minute, older ones go', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, historySeconds: 0.05, sampleMs: 60_000 });
    await connected();
    client.watch('cpu.usage', () => {});

    for (let i = 1; i <= 150; i++) hub.send({ ts: i, values: { 'cpu.usage': { v: i } } });
    assert.equal(client.history('cpu.usage').length, 150, 'more readings than a reading a second, all within the time');

    await settle(80);
    hub.send({ ts: 200, values: { 'cpu.usage': { v: 7 } } });
    assert.deepEqual(client.history('cpu.usage').map(p => p.v), [7]);
  });

  test('a steady value gets a reading every sampleMs, so the chart draws a flat line', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, sampleMs: 20 });
    await connected();
    let calls = 0;
    client.watch('ram.usage', () => calls++);
    hub.send({ ts: 1, values: { 'ram.usage': { v: 51 } } });

    await settle(110);

    const history = client.history('ram.usage');
    assert.ok(history.length >= 3, `expected several readings, got ${history.length}`);
    assert.ok(history.every(p => p.v === 51));
    assert.ok(calls >= history.length);
  });

  test("the server's last minute comes before the client's own readings, on the phone's clock", async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, sampleMs: 60_000 });
    await connected();
    let calls = 0;
    client.watch('cpu.usage', () => calls++);
    client.watch('ram.usage', () => {});
    hub.send({ ts: 1, values: { 'cpu.usage': { v: 50 } } });
    const own = client.history('cpu.usage')[0].t;

    // The PC's clock is 1000 s behind; its readings end three seconds ago, with one second missing.
    const serverNow = Math.round(Date.now() / 1000) - 1000;
    hub.history({ ts: serverNow, keys: { 'cpu.usage': { from: serverNow - 6, v: [10, 11, null, 13] }, 'gpu.0.usage': { from: 0, v: [1] } } });

    const points = client.history('cpu.usage');
    assert.deepEqual(points.map(p => p.v), [10, 11, 13, 50], 'the gap stays out; the own reading comes last');
    assert.ok(Math.abs(points[2].t - (own - 3)) < 1.5, 'moved to the phone clock');
    assert.ok(calls > 0);
    assert.equal(client.history('gpu.0.usage').length, 0, 'keys nobody watches are ignored');
  });

  test('history is the same array until a new reading comes', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, sampleMs: 60_000 });
    await connected();
    client.watch('cpu.usage', () => {});
    hub.send({ ts: 1, values: { 'cpu.usage': { v: 5 } } });

    assert.equal(client.history('cpu.usage'), client.history('cpu.usage'));
    const before = client.history('cpu.usage');
    hub.send({ ts: 2, values: { 'cpu.usage': { v: 6 } } });
    assert.notEqual(client.history('cpu.usage'), before);
  });

  test('nothing is written while paused, so the time without data is a gap', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, sampleMs: 20 });
    await connected();
    client.watch('ram.usage', () => {});
    hub.send({ ts: 1, values: { 'ram.usage': { v: 51 } } });

    client.pause();
    const length = client.history('ram.usage').length;
    await settle(80);

    assert.equal(client.history('ram.usage').length, length);
  });

  test('an unsubscribed key forgets its value and history', async () => {
    await connected();
    const stop = client.watch('cpu.usage', () => {});
    await settle();
    hub.send({ ts: 1, values: { 'cpu.usage': { v: 5 } } });

    stop();
    await settle();

    assert.equal(client.get('cpu.usage'), undefined);
    assert.deepEqual(client.history('cpu.usage'), []);
  });

  test('the last value and history stay beside it, for a page that comes back, until the new ones come', async () => {
    await connected();
    const stop = client.watch('cpu.usage', () => {});
    await settle();
    const now = Math.floor(Date.now() / 1000);
    hub.send({ ts: now, values: { 'cpu.usage': { v: 5 } } });
    stop();
    await settle();
    assert.deepEqual(client.last('cpu.usage'), { v: 5 });
    assert.deepEqual(client.lastHistory('cpu.usage').map(p => p.v), [5]);

    client.watch('cpu.usage', () => {});
    await settle();
    assert.equal(client.get('cpu.usage'), undefined);
    assert.deepEqual(client.last('cpu.usage'), { v: 5 });

    hub.send({ ts: now, values: { 'cpu.usage': { v: 7 } } });
    assert.deepEqual(client.get('cpu.usage'), { v: 7 });
    assert.equal(client.last('cpu.usage'), undefined);
    assert.deepEqual(client.history('cpu.usage').map(p => p.v), [5, 7]);
  });

  test('the last value is forgotten after a minute, sooner when it is watched and nothing new comes', async t => {
    await connected();
    for (const key of ['cpu.usage', 'ram.usage']) {
      const stop = client.watch(key, () => {});
      await settle();
      hub.send({ ts: 1, values: { [key]: { v: 5 } } });
      stop();
      await settle();
    }
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    let heard = 0;
    let forgotten = 0;
    client.onForget(() => forgotten++);
    client.watch('cpu.usage', () => heard++);
    t.mock.timers.tick(1);
    for (let i = 0; i < 5; i++) await Promise.resolve();

    t.mock.timers.tick(5_100);
    assert.equal(client.last('cpu.usage'), undefined);
    assert.equal(heard, 1);
    assert.deepEqual(client.last('ram.usage'), { v: 5 });

    t.mock.timers.tick(60_000);
    assert.equal(client.last('ram.usage'), undefined);
    assert.equal(forgotten, 2);
  });

  test('values stay while paused, so the screen does not go blank in the background', async () => {
    await connected();
    client.watch('cpu.usage', () => {});
    hub.send({ ts: 1, values: { 'cpu.usage': { v: 5 } } });

    client.pause();

    assert.deepEqual(client.get('cpu.usage'), { v: 5 });
  });
});

describe('kind', () => {
  test('the admin panel says so in Hello, a device sends no kind', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'Admin panel', kind: 'admin', createHub: () => hub });

    await connected();

    assert.deepEqual(hub.argsOf('Hello'), [[{ protocol: PROTOCOL_VERSION, device: 'Admin panel', token: null, kind: 'admin' }]]);
  });
});

describe('token', () => {
  test('is asked before every connection and sent in Hello', async () => {
    const tokens = ['first', 'second'];
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, retryDelays: [20], token: async () => tokens.shift() ?? null });

    await connected();
    hub.drop();
    await settle(50);

    assert.deepEqual(
      hub.argsOf('Hello').map(args => (args[0] as { token: string }).token),
      ['first', 'second'],
    );
  });

  test('goes into the HTTP headers once connected', async () => {
    client = new DeskClient({ url: 'http://pc', device: 'd', createHub: () => hub, token: () => 'abc' });
    assert.deepEqual(client.authHeaders(), {});

    await connected();

    assert.deepEqual(client.authHeaders(), { Authorization: 'Bearer abc' });
  });

  test('a token that cannot be had is a failed attempt, tried again', async () => {
    let calls = 0;
    client = new DeskClient({
      url: 'http://pc',
      device: 'd',
      createHub: () => hub,
      retryDelays: [20],
      token: async () => {
        if (calls++ === 0) throw new Error('HTTP 500');
        return 'abc';
      },
    });

    client.start();
    await settle();
    const waiting = client.getState();
    assert.equal(waiting.status === 'waiting' && waiting.error, 'No token: HTTP 500');
    assert.equal(hub.count('start'), 0, 'no connection without a token');

    await settle(50);
    assert.equal(client.getState().status, 'connected');
  });

  test('a server that says "not paired" is not asked again', async () => {
    hub.hello = new Error("An unexpected error occurred invoking 'Hello' on the server. HubException: This device is not paired with the server.");

    client.start();
    await settle(50);

    assert.deepEqual(client.getState(), { status: 'refused', error: 'This device is not paired with the server.' });
    assert.equal(hub.count('Hello'), 1);
  });
});

describe('catalog', () => {
  test('CatalogChanged from the server reaches the listeners until they stop listening', async () => {
    await connected();
    let calls = 0;
    const stop = client.onCatalogChanged(() => calls++);

    hub.catalogChanged();
    stop();
    hub.catalogChanged();

    assert.equal(calls, 1);
  });
});

describe('dashboards', () => {
  test('DashboardsChanged from the server reaches the listeners until they stop listening', async () => {
    await connected();
    let calls = 0;
    const stop = client.onDashboardsChanged(() => calls++);

    hub.dashboardsChanged();
    stop();
    hub.dashboardsChanged();

    assert.equal(calls, 1);
  });

  test('a reconnect says the dashboards may have changed, the first connection does not', async () => {
    let calls = 0;
    client.onDashboardsChanged(() => calls++);
    await connected();
    assert.equal(calls, 0);

    hub.drop();
    await settle(40);

    assert.equal(client.getState().status, 'connected');
    assert.equal(calls, 1);
  });
});

describe('actions', () => {
  test('an action with a value sends { value }, one without sends null', async () => {
    await connected();

    assert.deepEqual(await client.action('audio.setVolume', 30), { ok: true });
    await client.action('audio.toggleMute');

    assert.deepEqual(hub.argsOf('Action'), [
      ['audio.setVolume', { value: 30 }],
      ['audio.toggleMute', null],
    ]);
  });

  test("the server's answer comes back as it is", async () => {
    await connected();
    hub.actionResult = { ok: false, error: 'Value must be 0-100', code: 'invalidArguments' };

    assert.deepEqual(await client.action('audio.setVolume', 500), hub.actionResult);
  });

  test('steps of the mouse go as they are, and its answers come back as those of actions', async () => {
    await connected();
    hub.actionResult = { ok: false, error: 'The PC is locked', code: 'failed' };
    const steps: MouseStep[] = [{ do: 'move', x: 3, y: -1 }, { do: 'press', button: 'left' }];

    assert.deepEqual(await client.mouse(steps), hub.actionResult);
    assert.deepEqual(hub.argsOf('Mouse'), [[steps]]);
  });

  test('without a connection an action fails at once, without throwing', async () => {
    const result = await client.action('audio.setVolume', 30);

    assert.deepEqual(result, { ok: false, error: 'Not connected to the server', code: 'notConnected' });
    assert.equal(hub.count('Action'), 0);
  });
});
