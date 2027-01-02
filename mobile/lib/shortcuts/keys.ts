/**
 * The keys of a keyboard shortcut, written as the server keeps them (DeskDash.Core KeyChord): "Ctrl+Shift+M". The names of
 * the keys are the same there. No React here: tested under Node (shortcuts.test.ts).
 */
export const MODIFIERS = ['Ctrl', 'Shift', 'Alt', 'Win'] as const;
export type Modifier = (typeof MODIFIERS)[number];

const range = (count: number, name: (i: number) => string) => Array.from({ length: count }, (_, i) => name(i));

/** Every key but the modifiers, under headings. The punctuation is named by its place on a US keyboard. */
export const KEY_GROUPS: readonly { name: string; keys: readonly string[] }[] = [
  { name: 'Letters', keys: range(26, i => String.fromCharCode(65 + i)) },
  { name: 'Digits', keys: range(10, String) },
  { name: 'Function keys', keys: range(24, i => `F${i + 1}`) },
  { name: 'Editing and moving', keys: ['Enter', 'Esc', 'Tab', 'Space', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right', 'PrintScreen', 'Pause'] },
  { name: 'Punctuation', keys: ['Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash'] },
  { name: 'Number pad', keys: [...range(10, i => `Num${i}`), 'NumAdd', 'NumSubtract', 'NumMultiply', 'NumDivide', 'NumDecimal'] },
];

const KEYS = new Set(KEY_GROUPS.flatMap(group => group.keys));

const LABELS: Readonly<Record<string, string>> = {
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Delete: 'Del',
  Insert: 'Ins',
  Backspace: '⌫',
  PrintScreen: 'PrtSc',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumAdd: 'Num +',
  NumSubtract: 'Num -',
  NumMultiply: 'Num *',
  NumDivide: 'Num /',
  NumDecimal: 'Num .',
};

/** What is printed on a key: "M", "Esc", "↑", ",". */
export const keyLabel = (key: string): string => LABELS[key] ?? key.replace(/^Num(\d)$/, 'Num $1');

/** The modifiers and the key of a shortcut; an empty key for what is none yet. */
export interface Chord {
  modifiers: readonly Modifier[];
  key: string;
}

export function readChord(keys: string): Chord {
  const parts = keys.split('+');
  const key = parts.pop() ?? '';
  return { modifiers: MODIFIERS.filter(m => parts.includes(m)), key };
}

/** As the server keeps it; the modifiers always in the same order. */
export const writeChord = ({ modifiers, key }: Chord): string => [...MODIFIERS.filter(m => modifiers.includes(m)), key].join('+');

/** For people: "Ctrl+Shift+," in place of "Ctrl+Shift+Comma". */
export function keysText(keys: string): string {
  const { modifiers, key } = readChord(keys);
  return [...modifiers, ...(key === '' ? [] : [keyLabel(key)])].join('+');
}

/** What a browser says about a pressed key. */
export interface PressedKey {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** Codes of a browser that are not called as the keys here; the rest of the punctuation and F1 to F24 are. */
const CODES: Readonly<Record<string, string>> = {
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  NumpadEnter: 'Enter',
};

/** The shortcut that was pressed; undefined while only modifiers are, and for a key there is no name for. */
export function pressedChord(event: PressedKey): Chord | undefined {
  // A letter by what it types, as the keyboard of the PC may not be a QWERTY one; with Alt it may type another (ą).
  const typed = /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : undefined;
  const key = typed ?? CODES[event.code] ?? event.code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num');
  if (!KEYS.has(key)) return undefined;
  const held: Record<Modifier, boolean> = { Ctrl: event.ctrlKey, Shift: event.shiftKey, Alt: event.altKey, Win: event.metaKey };
  return { modifiers: MODIFIERS.filter(m => held[m]), key };
}
