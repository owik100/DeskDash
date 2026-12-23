import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { TextStorage } from '../saved-dashboard.ts';
import { createTimerStore } from './timer-store.ts';
import { reminderPlan } from './reminder.ts';
import { MINUTE, newCountdown, newStopwatch, toggleCountdown, toggleStopwatch } from './timers.ts';

const T = 1_800_000_000_000;
const running = toggleCountdown(newCountdown(MINUTE), T, { name: 'Tea', sound: true });
const watch = toggleStopwatch(newStopwatch, T);

function memory(text?: string): TextStorage & { items: Map<string, string> } {
  const items = new Map<string, string>(text === undefined ? [] : [['deskdash.timers', text]]);
  return {
    items,
    getItem: async key => items.get(key) ?? null,
    setItem: async (key, value) => void items.set(key, value),
    removeItem: async key => void items.delete(key),
  };
}

const saved = () => new Promise(resolve => setTimeout(resolve, 5));

describe('the timer store', () => {
  test('a running timer is there again after the app was closed', async () => {
    const storage = memory();
    const first = createTimerStore(storage);
    first.update('a/tea', () => running);
    first.update('a/watch', () => watch);
    await saved();

    const second = createTimerStore(storage);
    await second.ready;

    assert.deepEqual(second.entries().get('a/tea'), running);
    assert.deepEqual(second.entries().get('a/watch'), watch);
  });

  test('tells its listeners, keeps the same object while nothing changes, and forgets what is as new', async () => {
    const storage = memory();
    const store = createTimerStore(storage);
    let calls = 0;
    const stop = store.subscribe(() => calls++);
    store.update('a/tea', () => running);
    const before = store.entries();
    store.update('a/tea', entry => entry ?? null);
    store.update('a/none', () => null);
    store.settle(T);
    assert.equal(store.entries(), before);
    assert.equal(calls, 1);

    store.update('a/tea', () => null);
    stop();
    store.update('a/tea', () => running);
    store.update('a/tea', () => null);
    await saved();
    assert.equal(calls, 2);
    assert.equal(storage.items.size, 0);
  });

  test('one started before the saved ones were read stays', async () => {
    const store = createTimerStore(memory(JSON.stringify({ 'a/tea': newCountdown(1), 'a/watch': watch })));
    store.update('a/tea', () => running);
    await store.ready;
    assert.equal(store.entries().get('a/tea'), running);
    assert.deepEqual(store.entries().get('a/watch'), watch);
  });

  test('turns timers past their end into finished ones', () => {
    const store = createTimerStore(memory());
    store.update('a/tea', () => running);
    store.settle(T + 2 * MINUTE);
    const entry = store.entries().get('a/tea');
    assert.ok(entry?.kind === 'timer' && entry.status === 'done' && entry.endedAt === T + MINUTE);
  });

  test('drops the timers of removed widgets, only on that dashboard, also ones not read yet', async () => {
    const store = createTimerStore(memory(JSON.stringify({ 'a/tea': running, 'a/gone': running, 'a/now-a-watch': running, 'ab/tea': running })));
    await store.prune('a', [{ id: 'tea', kind: 'timer' }, { id: 'now-a-watch', kind: 'stopwatch' }]);
    assert.deepEqual([...store.entries().keys()], ['a/tea', 'ab/tea']);
  });

  test('unpairing clears them, also ones not read yet', async () => {
    const storage = memory(JSON.stringify({ 'a/tea': running }));
    const store = createTimerStore(storage);
    store.clear();
    await saved();
    assert.equal(store.entries().size, 0);
    assert.equal(storage.items.size, 0);
  });

  test('damaged entries and a failing storage are no error for the app', async t => {
    t.mock.method(console, 'warn', () => {});
    const some = createTimerStore(memory(JSON.stringify({ 'a/tea': running, 'a/bad': { kind: 'timer' } })));
    await some.ready;
    assert.deepEqual([...some.entries().keys()], ['a/tea']);
    await createTimerStore(memory('{"a')).ready;

    const fail = async () => {
      throw new Error('disk full');
    };
    const store = createTimerStore({ getItem: fail, setItem: fail, removeItem: fail });
    store.update('a/tea', () => running);
    await saved();
    assert.equal(store.entries().size, 1);
  });
});

describe('the reminders in the store', () => {
  const plan = (text: string) => reminderPlan({ id: 'w', kind: 'reminder', bind: {}, config: { text, from: '00:00', to: '24:00' } });
  const of = (store: ReturnType<typeof createTimerStore>, key: string) => {
    const entry = store.entries().get(key);
    assert.ok(entry?.kind === 'reminder', key);
    return entry;
  };

  test('run without their widget on screen, and only those of the dashboard shown', async () => {
    const store = createTimerStore(memory());
    store.update('a/tea', () => running);
    await store.remind('a', new Map([['water', plan('Water')]]), () => T);
    assert.deepEqual([of(store, 'a/water').active, of(store, 'a/water').status], [true, 'waiting']);
    await store.remind('b', new Map([['eyes', plan('Eyes')]]), () => T);
    assert.deepEqual([of(store, 'a/water').active, of(store, 'b/eyes').active], [false, true]);
    assert.equal(store.entries().get('a/tea'), running);
  });

  test('take new options, and nothing is written when there are none', async () => {
    const store = createTimerStore(memory());
    await store.remind('a', new Map([['water', plan('Water')]]), () => T);
    const before = store.entries();
    await store.remind('a', new Map([['water', plan('Water')]]), () => T + MINUTE);
    assert.equal(store.entries(), before);
    await store.remind('a', new Map([['water', plan('Tea')]]), () => T + MINUTE);
    assert.equal(of(store, 'a/water').plan.name, 'Tea');
  });

  test('go on after the app was closed, with the count', async () => {
    const storage = memory();
    const first = createTimerStore(storage);
    await first.remind('a', new Map([['water', plan('Water')]]), () => T);
    first.update('a/water', entry => (entry?.kind === 'reminder' ? { ...entry, count: 2 } : null));
    await saved();
    const second = createTimerStore(storage);
    await second.remind('a', new Map([['water', plan('Water')]]), () => T + MINUTE);
    assert.equal(of(second, 'a/water').count, 2);
  });

  test('stand while the app is off the screen, also closed meanwhile; a timer goes on', async () => {
    const all = (every: number) => reminderPlan({ id: 'w', kind: 'reminder', bind: {}, config: { text: 'Water', from: '00:00', to: '24:00', every } });
    const next = (store: ReturnType<typeof createTimerStore>, key: string) => {
      const entry = of(store, key);
      return entry.status === 'waiting' ? entry.nextAt : undefined;
    };
    const storage = memory();
    const first = createTimerStore(storage);
    first.update('a/tea', () => running);
    await first.remind('a', new Map([['water', all(10)]]), () => T);
    first.leave(T + 4 * MINUTE);
    // Added in the editor meanwhile.
    await first.remind('a', new Map([['water', all(10)], ['eyes', all(5)]]), () => T + 5 * MINUTE);
    first.settle(T + 30 * MINUTE);
    assert.deepEqual([of(first, 'a/water').status, of(first, 'a/eyes').status], ['waiting', 'waiting']);
    const tea = first.entries().get('a/tea');
    assert.ok(tea?.kind === 'timer' && tea.status === 'done');
    await saved();

    const second = createTimerStore(storage);
    await second.ready;
    for (const store of [first, second]) {
      store.back(T + 40 * MINUTE);
      assert.deepEqual([next(store, 'a/water'), next(store, 'a/eyes')], [T + 46 * MINUTE, T + 45 * MINUTE]);
    }
  });
});
