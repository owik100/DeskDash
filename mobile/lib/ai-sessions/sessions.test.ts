import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { demoSessions } from '../demo/demo-sessions.ts';
import { lineOf } from '../rates/rate-card.ts';
import { ROW_GAP, countText, readSessions, sessionName, sessionsCard, stateText, timeOf, type AiSession } from './sessions.ts';

const NOW = 1_800_000_000_000;
const session = (id: string, more: Partial<AiSession> = {}): AiSession => ({ id, app: 'claude', name: `Session ${id}`, folder: 'webshop', state: 'working', need: null, since: NOW - 5 * 60_000, ...more });

describe('the sessions', () => {
  test('are read with what they have', () => {
    const read = readSessions({ sessions: [{ id: 'a', app: 'claude', name: 'Login', folder: 'web', state: 'waiting', need: 'permission', since: 1_800_000_000 }, { id: 'b', state: 'new', need: 'x' }, { name: 'no id' }, 3], problem: null });
    assert.deepEqual(read, {
      sessions: [
        { id: 'a', app: 'claude', name: 'Login', folder: 'web', state: 'waiting', need: 'permission', since: NOW },
        { id: 'b', app: '', name: null, folder: null, state: 'idle', need: null, since: null },
      ],
      problem: null,
    });
    assert.equal(readSessions({ sessions: [{ id: 'a', since: 1_800_000_000 }], problem: null }, 2400)?.sessions[0].since, NOW + 2400, "on the device's clock");
    assert.deepEqual(readSessions({ sessions: [], problem: 'outdated' }), { sessions: [], problem: 'outdated' });
    for (const none of [undefined, null, 'x', [], { problem: null }]) assert.equal(readSessions(none), null);
    assert.equal(readSessions(demoSessions(1_800_000_000))?.sessions.length, 3);
  });

  test('are called by their name, or only by their folder', () => {
    assert.deepEqual([sessionName(session('a'), false), sessionName(session('a'), true)], ['Session a', 'webshop']);
    assert.deepEqual([sessionName(session('a', { name: null }), false), sessionName(session('a', { folder: null }), true)], ['webshop', 'Claude Code']);
  });

  test('say what they need', () => {
    assert.deepEqual(
      [session('a'), session('a', { state: 'idle' }), ...(['permission', 'answer', null] as const).map(need => session('a', { state: 'waiting', need }))].map(stateText),
      ['Working', 'Idle', 'Needs permission', 'Has a question', 'Waiting for you'],
    );
    assert.equal(countText([session('a', { state: 'idle' }), session('b'), session('c', { state: 'waiting' }), session('d')]), '1 waiting · 2 working · 1 idle');
    assert.equal(countText([]), 'None open');
  });
});

test('the time runs by the second while a session works or waits, and is rough when idle', () => {
  const after = (state: AiSession['state'], seconds: number) => timeOf({ state, since: NOW }, NOW + seconds * 1000);
  assert.deepEqual([0, 42, 725, 3729].map(s => after('working', s)), ['0:00', '0:42', '12:05', '1:02:09']);
  assert.equal(after('waiting', 61), '1:01');
  assert.equal(after('working', -3), '0:00', 'the clock of the PC is ahead');
  assert.deepEqual([after('idle', 42), after('idle', 300)], ['now', '5 min']);
  assert.equal(timeOf({ state: 'working', since: null }, NOW), '');
});

describe('the card', () => {
  const several = (count: number) => Array.from({ length: count }, (_, i) => session(String(i), { state: i === 0 ? 'waiting' : i % 2 ? 'working' : 'idle' }));

  test('on real sizes', () => {
    const small = sessionsCard({ width: 66, height: 66 }, several(3), false, NOW);
    assert.ok(small.look === 'count' && small.main.state === 'waiting' && small.main.count === 1);
    const wide = sessionsCard({ width: 332, height: 150 }, several(3), false, NOW);
    assert.ok(wide.look === 'list' && wide.more === 0);
    assert.equal(wide.rows[0].under, 'Waiting for you · 5:00 · webshop');
    const low = sessionsCard({ width: 332, height: 60 }, several(6), false, NOW);
    assert.ok(low.look === 'list' && low.more === 4 && low.rows.length === 2);
    assert.equal(low.rows[1].right, 'Working · 5:00');
    const two = sessionsCard({ width: 332, height: 150 }, several(2).map((one, i) => (i === 1 ? { ...one, app: 'codex' } : one)), false, NOW);
    assert.ok(two.look === 'list' && two.rows[0].under.includes('Claude Code') && two.rows[1].under.includes('Codex'));
    const one = sessionsCard({ width: 332, height: 150 }, several(2), false, NOW);
    assert.ok(one.look === 'list' && one.rows.every(row => !row.under.includes('Claude Code')), 'one program is not named');
    const asked = new Set(['0']);
    const answer = [150, 60].map(height => sessionsCard({ width: 332, height }, several(6).slice(0, height === 150 ? 3 : 6), false, NOW, asked));
    assert.deepEqual(answer.map(card => card.look === 'list' && card.rows.map(row => row.right)), [['Answer', '', ''], ['Answer · 5:00', 'Working · 5:00']]);
    assert.ok(answer.every(card => card.look === 'list' && card.rightWidth > 30));
    const folders = sessionsCard({ width: 332, height: 150 }, several(3), true, NOW);
    assert.ok(folders.look === 'list' && folders.rows.every(row => row.name === 'webshop' && !row.under.includes('webshop') && !row.under.includes('Session')));
  });

  test('of any size keeps in its room, and a bigger one never shows fewer', () => {
    const shown = (width: number, height: number, count: number) => {
      const card = sessionsCard({ width, height }, several(count), false, NOW);
      const size = `${width}x${height}, ${count}`;
      if (card.look === 'count') {
        assert.ok(lineOf(card.font) + lineOf(card.small) + card.others.length * lineOf(11) <= Math.max(height, 40), `${size}: count`);
        return 0;
      }
      const rows = card.rows.map(row => lineOf(card.font) + (row.under ? lineOf(card.small) : 0));
      const lines = card.more > 0 ? [...rows, lineOf(card.font)] : rows;
      assert.ok(lines.reduce((sum, line) => sum + line, 0) + ROW_GAP * (lines.length - 1) <= height, `${size}: list`);
      assert.equal(card.rows.length + card.more, count);
      return card.rows.length;
    };
    for (const count of [1, 2, 3, 5, 12]) {
      for (let width = 44; width <= 700; width += 12) {
        for (let height = 40; height <= 500; height += 12) {
          const here = shown(width, height, count);
          for (const [w, h] of [[width + 12, height], [width, height + 12]]) assert.ok(shown(w, h, count) >= here, `${w}x${h} shows fewer than ${width}x${height} (${count})`);
        }
      }
    }
  });
});
