import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { DashboardWidget, JsonValue } from '../protocol/types';
import { DEMO_DASHBOARD } from '../demo/demo-data.ts';
import { findWidgetKind } from '../protocol/widget-kinds.ts';
import { createSessionAlerts, tellingWidget } from './session-alerts.ts';
import type { AiSession, SessionState } from './sessions.ts';

const NOW = 1_800_000_000_000;
const widget = (config: Record<string, JsonValue> = {}, id = 'w'): DashboardWidget => ({ id, kind: 'sessions', bind: { value: 'ai.sessions' }, config });
const session = (state: SessionState, more: Partial<AiSession> = {}): AiSession => ({ id: 'a', app: 'claude', name: 'Login', folder: 'web', state, need: null, since: NOW, ...more });

describe('the messages about sessions', () => {
  test('come from the first widget that has them on, on any page', () => {
    const page = (id: string, ...widgets: DashboardWidget[]) => ({ id, name: id, widgets });
    assert.equal(tellingWidget({ pages: [page('1', widget({ alert: 'none' })), page('2', widget({ alert: 'waiting' }, 'x'), widget({ alert: 'done' }, 'y'))] })?.id, 'x');
    assert.equal(tellingWidget({ pages: [page('1', widget({ alert: 'none' }))] }), undefined);
  });

  test('are on when nothing is set, for one that waits and one that is done, as the editor says', () => {
    assert.equal(findWidgetKind('sessions')?.options.find(o => o.name === 'alert')?.default, 'done');
    assert.equal(tellingWidget({ pages: [{ id: '1', name: '1', widgets: [widget()] }] })?.id, 'w');
    const store = createSessionAlerts();
    for (const [state, said] of [['working', undefined], ['waiting', 'waiting'], ['working', undefined], ['idle', 'done']] as const) {
      store.check('d', widget(), [session(state)], NOW);
      assert.equal(store.alerts().get('a')?.state, said);
    }
  });

  test('are off in the demo, where a session waits every minute', () => {
    assert.equal(tellingWidget(DEMO_DASHBOARD), undefined);
  });

  test('say once that a session waits, and go when it does not any more', () => {
    const store = createSessionAlerts();
    const w = widget({ alert: 'waiting' });
    store.check('d', w, [session('waiting')], NOW);
    assert.equal(store.alerts().size, 0, 'it waited already');
    store.check('d', w, [session('working')], NOW);
    store.check('d', w, [session('waiting', { need: 'permission' })], NOW);
    assert.deepEqual(store.alerts().get('a'), { ref: 'd/w', state: 'waiting', title: 'Login', detail: 'Claude Code needs your permission', until: undefined, ringUntil: NOW + 4000 });
    const shown = store.alerts();
    store.check('d', w, [session('waiting', { need: 'permission' })], NOW + 3_600_000);
    assert.equal(store.alerts(), shown);

    store.dismiss('a');
    store.check('d', w, [session('waiting')], NOW);
    assert.equal(store.alerts().size, 0, 'said already');
    store.check('d', w, [session('working')], NOW);
    store.check('d', w, [session('waiting', { need: 'answer' })], NOW);
    assert.equal(store.alerts().get('a')?.detail, 'Claude Code has a question');
    store.check('d', w, [session('working')], NOW);
    assert.equal(store.alerts().size, 0, 'answered');
    store.check('d', w, [session('idle')], NOW);
    assert.equal(store.alerts().size, 0, 'done is not asked for');
  });

  test('leave a question shown with its answers to its card, also just after the answer', () => {
    const store = createSessionAlerts();
    const w = widget({ alert: 'done' });
    const waits = [session('waiting', { need: 'answer' }), session('waiting', { id: 'b' })];
    store.check('d', w, [session('working'), session('working', { id: 'b' })], NOW);
    store.asked(new Set(['a']));
    store.check('d', w, waits, NOW);
    assert.deepEqual([...store.alerts().keys()], ['b']);
    store.asked(new Set());
    store.check('d', w, waits, NOW);
    assert.deepEqual([...store.alerts().keys()], ['b'], 'answered here, the PC still says it waits');

    store.check('d', w, [session('working')], NOW);
    store.check('d', w, [session('waiting', { need: 'permission' })], NOW);
    assert.equal(store.alerts().get('a')?.detail, 'Claude Code needs your permission', 'the next wait is said');
    store.asked(new Set(['a']));
    assert.equal(store.alerts().size, 0, 'said before its question came');
    store.asked(new Set());
    store.check('d', w, [session('working')], NOW);
    store.check('d', w, [session('idle')], NOW);
    assert.equal(store.alerts().get('a')?.state, 'done');

    // Answered before the sessions were looked at even once.
    store.check('d', w, [session('working')], NOW);
    store.asked(new Set(['a']));
    store.asked(new Set());
    store.check('d', w, [session('waiting', { need: 'answer' })], NOW);
    assert.equal(store.alerts().size, 0);
  });

  test('say that one is done, for a minute, when asked for it', () => {
    const store = createSessionAlerts();
    const w = widget({ alert: 'done', alertSound: false, label: 'folder' });
    store.check('d', w, [session('working'), session('idle', { id: 'b' })], NOW);
    store.check('d', w, [session('idle'), session('idle', { id: 'b' })], NOW);
    assert.deepEqual([...store.alerts().keys()], ['a']);
    assert.deepEqual(store.alerts().get('a'), { ref: 'd/w', state: 'done', title: 'web', detail: 'Claude Code is done', until: NOW + 60_000, ringUntil: undefined });
    store.check('d', w, [session('idle')], NOW + 60_000);
    assert.equal(store.alerts().size, 0);

    store.check('d', w, [session('working')], NOW);
    store.check('d', w, [session('idle', { since: NOW - 3_600_000 })], NOW);
    assert.equal(store.alerts().size, 0, 'an hour ago');
  });

  test('a new session that waits is said, a closed one takes its message with it, and so does the end of watching', () => {
    const store = createSessionAlerts();
    const w = widget({ alert: 'waiting' });
    store.check('d', w, [], NOW);
    store.check('d', w, [session('waiting')], NOW);
    assert.equal(store.alerts().get('a')?.detail, 'Claude Code is waiting for you');
    store.check('d', w, [], NOW);
    assert.equal(store.alerts().size, 0);
    store.check('d', w, [session('waiting')], NOW);
    store.clear();
    assert.equal(store.alerts().size, 0);
    store.check('d', w, [session('waiting')], NOW);
    assert.equal(store.alerts().size, 0, 'the first look again');
  });
});
