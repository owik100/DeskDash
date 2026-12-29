import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { JsonValue } from '../protocol/types';
import { lineOf } from '../rates/rate-card.ts';
import { MIN_BUTTON, MIN_SCENE, OBS_GAP, buttonLook, obsCard, obsTime, outputLabel, pageOf, readObs, withPause, type ObsCard } from './obs.ts';

const ready: JsonValue = {
  state: 'ready',
  stream: { active: false, reconnecting: false, seconds: 0 },
  record: { active: true, paused: true, seconds: 65.9 },
  scene: 'Game',
  scenes: ['Start', 'Game', 3],
  sounds: [{ name: 'Mic', muted: true, mic: true }, { muted: true }, 'x', { name: 'Desktop' }],
};
const sounds = [{ name: 'Mic', muted: true, mic: true }, { name: 'Desktop', muted: false, mic: false }];
const idle = { active: false, halted: false, seconds: 0 };

describe('what the PC says of OBS', () => {
  test('is read with what it has', () => {
    assert.deepEqual(readObs(ready), { state: 'ready', record: { active: true, halted: true, seconds: 65 }, stream: idle, scene: 'Game', scenes: ['Start', 'Game'], sounds });
    assert.deepEqual(readObs({ state: 'ready' }), { state: 'ready', record: idle, stream: idle, scene: null, scenes: [], sounds: [] });
    assert.deepEqual(readObs({ state: 'off', message: 'x', app: 'a1' }), { state: 'off', app: 'a1' });
    assert.deepEqual(readObs({ state: 'off' }), { state: 'off', app: null });
    assert.deepEqual(readObs({ state: 'setup', message: 'Enter the password' }), { state: 'setup', message: 'Enter the password' });
    for (const none of [undefined, null, 'x', [], { state: 1 }, { state: 'new' }]) assert.equal(readObs(none), null);
  });

  test('is said in few words', () => {
    const on = { active: true, halted: false, seconds: 5 };
    assert.deepEqual([outputLabel('record', idle, null), outputLabel('record', on, null), outputLabel('record', { ...on, halted: true }, null)], ['Record', 'Recording', 'Paused']);
    assert.deepEqual([outputLabel('stream', idle, null), outputLabel('stream', on, null), outputLabel('stream', { ...on, halted: true }, null)], ['Go live', 'Live', 'Reconnecting']);
    assert.deepEqual([outputLabel('stream', idle, true), outputLabel('stream', on, false), outputLabel('stream', on, true)], ['Starting…', 'Stopping…', 'Live']);
    assert.deepEqual([0, 65, 3599, 3725, 36_000].map(obsTime), ['0:00', '1:05', '59:59', '1:02:05', '10:00:00']);
  });
});

/** The height and width the parts take, which must not be more than the card has. */
function taken(card: ObsCard) {
  const main = takenByMain(card);
  if (!card.sounds) return main;
  const { columns, rows, size } = card.sounds;
  const strip = { width: size.width * columns + OBS_GAP * (columns - 1), height: size.height * rows + OBS_GAP * (rows - 1) };
  return { width: Math.max(main.width, strip.width), height: main.height + (main.height > 0 ? OBS_GAP : 0) + strip.height };
}

function takenByMain(card: ObsCard) {
  const row = card.outputsIn === 'row';
  const buttons = {
    width: row ? card.button.width * card.outputs + OBS_GAP * (card.outputs - 1) : card.button.width,
    height: row ? card.button.height : card.button.height * card.outputs + OBS_GAP * (card.outputs - 1),
  };
  if (card.scenesAt === 'none') return card.outputs === 0 ? { width: 0, height: 0 } : buttons;
  const scenes = { width: card.scene.width * card.columns + OBS_GAP * (card.columns - 1), height: card.scene.height * card.rows + OBS_GAP * (card.rows - 1) };
  if (card.outputs === 0) return scenes;
  return card.scenesAt === 'under'
    ? { width: Math.max(buttons.width, scenes.width), height: buttons.height + OBS_GAP + scenes.height }
    : { width: buttons.width + OBS_GAP + scenes.width, height: Math.max(buttons.height, scenes.height) };
}

describe('the card', () => {
  test('on real sizes', () => {
    const at = (width: number, height: number, scenes = 6) => {
      const card = obsCard({ width, height }, 2, scenes);
      return [card.outputs, card.outputsIn, card.scenesAt, Math.min(card.columns * card.rows, scenes)];
    };
    assert.deepEqual(at(66, 66), [1, 'row', 'none', 0], 'one cell: the first of them');
    assert.deepEqual(at(160, 66), [2, 'row', 'none', 0], 'two cells wide');
    assert.deepEqual(at(66, 160), [2, 'column', 'none', 0], 'two cells high');
    assert.deepEqual(at(150, 150), [2, 'row', 'under', 4], 'a small square: some of the scenes');
    assert.deepEqual(at(332, 150)[3], 6, 'the whole width of a phone: all of them');
    assert.deepEqual(at(332, 150, 0), [2, 'row', 'none', 0], 'without scenes the buttons take it all');
  });

  test('of any size keeps in its room, with buttons for a finger, and a bigger one never shows less', () => {
    const shown = (width: number, height: number, outputs: number, scenes: number, muted: number) => {
      const card = obsCard({ width, height }, outputs, scenes, muted);
      const size = `${width}x${height}, ${outputs} buttons, ${scenes} scenes, ${muted} sounds`;
      const used = taken(card);
      assert.ok(used.width <= width && used.height <= height, `${size}: takes ${used.width}x${used.height}`);
      if (outputs > 0) assert.ok(card.button.width >= MIN_BUTTON && card.button.height >= MIN_BUTTON, `${size}: button ${card.button.width}x${card.button.height}`);
      if (card.scenesAt !== 'none') assert.ok(card.scene.width >= MIN_SCENE.width && card.scene.height >= MIN_SCENE.height, `${size}: scene`);
      if (card.sounds) assert.ok(card.sounds.size.width >= MIN_SCENE.width && card.sounds.size.height >= MIN_SCENE.height, `${size}: sound`);
      return { outputs: card.outputs, scenes: Math.min(card.columns * card.rows, scenes), sounds: card.sounds ? Math.min(card.sounds.columns * card.sounds.rows, muted) : 0 };
    };
    for (const outputs of [0, 1, 2]) {
      for (const scenes of [0, 1, 3, 6, 11]) {
        for (const muted of [0, 1, 3, 9]) {
          for (let width = 44; width <= 700; width += 16) {
            for (let height = 44; height <= 500; height += 16) {
              const here = shown(width, height, outputs, scenes, muted);
              for (const [w, h] of [[width + 16, height], [width, height + 16]]) {
                const more = shown(w, h, outputs, scenes, muted);
                // Eight scenes at once are enough for the sounds to take a row.
                const less = more.outputs < here.outputs || more.scenes < Math.min(here.scenes, 8) || more.sounds < here.sounds;
                assert.ok(!less, `${w}x${h} ${JSON.stringify(more)} shows less than ${width}x${height} ${JSON.stringify(here)} (${outputs}, ${scenes}, ${muted})`);
              }
            }
          }
        }
      }
    }
  });

  test('the sounds come where the scenes have their room, or alone', () => {
    const at = (width: number, height: number, outputs: number, scenes: number) => {
      const card = obsCard({ width, height }, outputs, scenes, 3);
      return card.sounds ? card.sounds.columns * card.sounds.rows : 0;
    };
    assert.equal(at(332, 150, 2, 6), 0, 'the scenes first');
    assert.equal(at(332, 150, 2, 4), 3);
    assert.equal(at(332, 240, 2, 6), 3);
    assert.equal(at(160, 150, 2, 0), 4, 'two rows without scenes: three sounds and an empty place');
    assert.equal(at(66, 66, 0, 0), 1, 'the smallest card: the first one');
  });

  test('a running recording has a button to pause it where both fit', () => {
    assert.equal(withPause({ width: 72, height: 60 }), null);
    assert.deepEqual(withPause({ width: 163, height: 60 }), { in: 'row', main: { width: 115, height: 60 }, pause: { width: 42, height: 60 } });
    assert.deepEqual(withPause({ width: 72, height: 150 }), { in: 'column', main: { width: 72, height: 102 }, pause: { width: 72, height: 42 } });
  });

  test('a button has room for all it shows', () => {
    for (let width = MIN_BUTTON; width <= 700; width += 7) {
      for (let height = MIN_BUTTON; height <= 500; height += 7) {
        const look = buttonLook({ width, height });
        const lines = look.time > 0 ? lineOf(look.label) + lineOf(look.time) : lineOf(look.label);
        const high = look.beside ? Math.max(look.icon, lines) : look.icon + 4 + lines;
        assert.ok(high <= height - 4, `${width}x${height}: ${high}`);
      }
    }
  });
});

describe('the pages of scenes', () => {
  const scenes = ['a', 'b', 'c', 'd', 'e'];

  test('all of them when they fit', () => {
    assert.deepEqual(pageOf(scenes, 5, 'c'), { names: scenes, page: 0, more: false });
    assert.deepEqual(pageOf(scenes, 0, 'c').names, []);
    assert.deepEqual(pageOf(scenes, 1, 'c'), { names: ['c'], page: 0, more: false });
  });

  test('else the page with the one on air first, and every scene is on some page', () => {
    assert.deepEqual(pageOf(scenes, 3, 'd'), { names: ['c', 'd'], page: 1, more: true });
    assert.deepEqual(pageOf(scenes, 3, null).page, 0);
    assert.deepEqual(pageOf(scenes, 3, 'gone').page, 0);
    assert.deepEqual([0, 1, 2].flatMap(page => pageOf(scenes, 3, 'd', page).names), scenes);
    assert.deepEqual(pageOf(scenes, 3, 'd', 3).page, 0, 'after the last one the first');
  });
});
