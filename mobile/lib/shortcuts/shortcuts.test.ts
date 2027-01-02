import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { SHORTCUT_ICONS, shortcutIconPath } from './icons.ts';
import { KEY_GROUPS, keysText, pressedChord, readChord, writeChord, type PressedKey } from './keys.ts';
import { READY_SHORTCUTS, readShortcuts } from './shortcuts.ts';

const press = (key: string, code: string, held: Partial<PressedKey> = {}) => {
  const chord = pressedChord({ key, code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...held });
  return chord && writeChord(chord);
};

describe('the keys', () => {
  test('are called as on the server', () => {
    const server = readFileSync(new URL('../../../src/DeskDash.Core/Shortcuts/KeyChord.cs', import.meta.url), 'utf8');
    const named = [...server.slice(server.indexOf('new[]'), server.indexOf('.Concat')).matchAll(/"(\w+)"/g)].map(m => m[1]);
    const here = KEY_GROUPS.flatMap(g => g.keys).filter(k => !/^(.|F\d+|Num\d)$/.test(k));
    assert.deepEqual([...here].sort(), named.sort());
  });

  test('of a shortcut are written in one order, and for people as they are printed', () => {
    assert.equal(writeChord({ modifiers: ['Win', 'Ctrl'], key: 'M' }), 'Ctrl+Win+M');
    assert.deepEqual(readChord('Ctrl+Shift+Comma'), { modifiers: ['Ctrl', 'Shift'], key: 'Comma' });
    assert.equal(keysText('Ctrl+Shift+Comma'), 'Ctrl+Shift+,');
    assert.equal(keysText('Num7'), 'Num 7');
    assert.equal(keysText('Ctrl+'), 'Ctrl');
  });

  test('pressed in a browser are read, a letter by what it types', () => {
    assert.equal(press('c', 'KeyC', { ctrlKey: true }), 'Ctrl+C');
    assert.equal(press('a', 'KeyQ', { ctrlKey: true }), 'Ctrl+A', 'a French keyboard');
    assert.equal(press('ą', 'KeyA', { ctrlKey: true, altKey: true }), 'Ctrl+Alt+A', 'a Polish one');
    assert.equal(press('!', 'Digit1', { shiftKey: true }), 'Shift+1');
    assert.equal(press('Escape', 'Escape', { ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+Esc');
    assert.equal(press('ArrowUp', 'ArrowUp', { metaKey: true }), 'Win+Up');
    assert.equal(press('7', 'Numpad7'), 'Num7');
    assert.equal(press('+', 'NumpadAdd'), 'NumAdd');
    assert.equal(press('Enter', 'NumpadEnter'), 'Enter');
    assert.equal(press('<', 'Comma', { shiftKey: true }), 'Shift+Comma');
    assert.equal(press('F13', 'F13'), 'F13');
    assert.equal(press('Control', 'ControlLeft', { ctrlKey: true }), undefined);
    assert.equal(press('AudioVolumeUp', 'AudioVolumeUp'), undefined);
  });
});

test('the list of the PC is read, and broken items are left out', () => {
  assert.deepEqual(readShortcuts([{ id: 'a', name: 'Copy', keys: 'Ctrl+C', icon: 'copy' }, { id: 'b', name: 'Next', keys: 'F5' }, { id: 'c', name: 'x' }, null, 'x']), [
    { id: 'a', name: 'Copy', keys: 'Ctrl+C', icon: 'copy' },
    { id: 'b', name: 'Next', keys: 'F5', icon: null },
  ]);
  assert.equal(readShortcuts(undefined), null);
  assert.equal(readShortcuts({}), null);
});

test('the ready-made ones have keys and icons there are, each once', () => {
  const keys = new Set(KEY_GROUPS.flatMap(g => g.keys));
  const all = READY_SHORTCUTS.flatMap(g => g.shortcuts);
  for (const shortcut of all) {
    const chord = readChord(shortcut.keys);
    assert.ok(keys.has(chord.key), shortcut.name);
    assert.equal(writeChord(chord), shortcut.keys);
    assert.ok(shortcutIconPath(shortcut.icon), shortcut.name);
  }
  assert.equal(new Set(all.map(s => s.name)).size, all.length);
});

test('an icon has a name the server takes, and an unknown one draws nothing', () => {
  for (const name of Object.keys(SHORTCUT_ICONS)) assert.match(name, /^[a-z-]{1,32}$/);
  for (const name of [null, undefined, '', 'nope', 'toString']) assert.equal(shortcutIconPath(name), undefined);
});
