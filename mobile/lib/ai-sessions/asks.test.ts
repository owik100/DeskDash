import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { JsonValue } from '../protocol/types';
import { askLookOf, choose, createShownAsks, nothingChosen, readAsks } from './asks.ts';

const drink = { question: 'Tea or coffee?', header: 'Drink', multiple: false, options: [{ label: 'Tea', description: 'Green' }, { label: 'Coffee', description: null }] };
const extras = { question: 'With what?', header: null, multiple: true, options: ['Milk', 'Sugar', 'Honey'].map(label => ({ label, description: null })) };

describe('the questions of Claude Code', () => {
  test('are read whole, or left to the PC', () => {
    const ask = { id: 'a', app: 'claude', session: 's', folder: 'web', at: 1, questions: [drink, extras] };
    assert.deepEqual(readAsks([ask]), [{ id: 'a', app: 'claude', session: 's', folder: 'web', questions: [drink, extras], permission: null }]);
    assert.deepEqual(readAsks([{ ...ask, questions: [drink, { question: 'What else?' }] }, { ...ask, questions: [] }, { questions: [drink] }, 3]), []);
    for (const none of [undefined, null, {}, 'x']) assert.deepEqual(readAsks(none), []);
  });

  test('show what is to be allowed, or are left to the PC', () => {
    const run = { question: 'Run this command?', header: null, multiple: false, options: ['Allow', 'Deny'].map(label => ({ label, description: null })) };
    const ask = { id: 'a', app: 'codex', session: 's', folder: null, questions: [run], permission: { what: 'npm test', why: null } };
    assert.deepEqual(readAsks([ask]), [ask]);
    const wrongs: Record<string, JsonValue>[] = [{ permission: {} }, { permission: 'npm test' }, { permission: { what: '' } }, { questions: [drink] }, { questions: [run, run] }];
    for (const wrong of wrongs) {
      assert.deepEqual(readAsks([{ ...ask, ...wrong }]), []);
    }
  });

  test('take one answer, or more where that is allowed, in their order', () => {
    const ask = { questions: [drink, extras] };
    let chosen = nothingChosen(ask);
    assert.deepEqual(chosen, [[], []]);
    chosen = choose(chosen, 0, drink, 'Tea');
    chosen = choose(chosen, 0, drink, 'Coffee');
    chosen = choose(chosen, 1, extras, 'Honey');
    chosen = choose(chosen, 1, extras, 'Milk');
    assert.deepEqual(chosen, [['Coffee'], ['Milk', 'Honey']]);
    assert.deepEqual(choose(chosen, 1, extras, 'Milk'), [['Coffee'], ['Honey']]);
    assert.deepEqual(choose(chosen, 0, drink, 'Coffee'), chosen, 'a second tap keeps the only answer');
  });

  test('come up as the widgets say, on whatever page they are', () => {
    const page = (id: string, ...configs: Record<string, JsonValue>[]) => ({
      id, name: id, widgets: configs.map((config, i) => ({ id: `${id}${i}`, kind: 'sessions', bind: { value: 'ai.sessions' }, config })),
    });
    assert.deepEqual(askLookOf({ pages: [] }), { popup: false, sound: true });
    assert.deepEqual(askLookOf({ pages: [page('a', {}), page('b', { questions: 'popup' })] }), { popup: true, sound: true });
    assert.deepEqual(askLookOf({ pages: [page('a', { questions: 'large', questionSound: false }, {})] }), { popup: false, sound: false });
  });

  test('on screen are known, and said only when they change', () => {
    const shown = createShownAsks();
    let said = 0;
    const stop = shown.subscribe(() => said++);
    shown.set(['a']);
    shown.set(['a']);
    assert.ok(shown.sessions().has('a') && said === 1);
    shown.set([]);
    stop();
    shown.set(['b']);
    assert.equal(said, 2);
    const opened: string[] = [];
    const away = shown.onOpen(session => opened.push(session));
    shown.open('b');
    away();
    shown.open('b');
    assert.deepEqual(opened, ['b']);
  });
});
