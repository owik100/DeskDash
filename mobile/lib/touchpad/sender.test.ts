import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ActionResult, MouseStep } from '../protocol/types';
import { createMouseSender } from './sender.ts';

const move = (x: number, y = 0): MouseStep => ({ do: 'move', x, y });
const press: MouseStep = { do: 'press', button: 'left' };
const release: MouseStep = { do: 'release', button: 'left' };
const settle = () => new Promise(resolve => setImmediate(resolve));

/** A PC that answers when it is told to. */
function pc() {
  let now = 0;
  const sent: MouseStep[][] = [];
  const answers: ((result: ActionResult) => void)[] = [];
  const said: ActionResult[] = [];
  let timers: { at: number; work: () => void }[] = [];
  const sender = createMouseSender({
    send: steps => {
      sent.push(steps);
      return new Promise(resolve => answers.push(resolve));
    },
    onAnswer: result => said.push(result),
    now: () => now,
    after: (ms, work) => {
      const timer = { at: now + ms, work };
      timers.push(timer);
      return () => {
        timers = timers.filter(t => t !== timer);
      };
    },
  });
  return {
    sender,
    sent,
    said,
    answer: async (result: ActionResult = { ok: true }) => {
      answers.shift()!(result);
      await settle();
    },
    wait: (ms: number) => {
      now += ms;
      const due = timers.filter(t => t.at <= now);
      timers = timers.filter(t => t.at > now);
      due.forEach(t => t.work());
    },
  };
}

describe('the sender', () => {
  it('sends the first move at once and puts those that wait together', () => {
    const { sender, sent, wait } = pc();
    sender.push(move(1));
    sender.push(move(2, 1));
    sender.push(move(3, -4));
    assert.deepEqual(sent, [[move(1)]]);
    wait(12);
    assert.deepEqual(sent, [[move(1)], [move(5, -3)]]);
  });

  it('sends a button at once, after the moves before it', () => {
    const { sender, sent } = pc();
    sender.push(move(1));
    sender.push(move(2));
    sender.push(press);
    sender.push(release);
    assert.deepEqual(sent, [[move(1)], [move(2), press], [release]]);
  });

  it('does not fall behind a slow PC: what waits is one step, and goes when it answers', async () => {
    const { sender, sent, wait, answer } = pc();
    for (let i = 0; i < 50; i++) {
      sender.push(move(1));
      wait(20);
    }
    assert.equal(sent.length, 3);
    await answer();
    assert.deepEqual(sent[3], [move(47)]);
  });

  it('tells what went wrong, and forgets what was meant for a connection that is gone', async () => {
    const { sender, sent, said, answer, wait } = pc();
    for (let i = 0; i < 3; i++) sender.push(i % 2 === 0 ? press : release);
    sender.push(move(9));
    wait(20);
    await answer({ ok: false, error: 'The PC is locked', code: 'failed' });
    assert.deepEqual(said, [{ ok: false, error: 'The PC is locked', code: 'failed' }]);
    assert.equal(sent.length, 4);
    sender.push(move(5));
    await answer({ ok: false, code: 'notConnected' });
    await answer({ ok: false, code: 'notConnected' });
    await answer({ ok: false, code: 'notConnected' });
    assert.equal(sent.length, 4);
  });
});
