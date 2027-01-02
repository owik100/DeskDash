/**
 * The keyboard shortcuts the PC lets a device press (DeskDash.Core ShortcutsProvider, the data key shortcuts.list),
 * checked, and the ready-made ones of the editor. They fill a card as the apps do (lib/apps/apps.ts). No React here:
 * tested under Node (shortcuts.test.ts).
 */
import type { JsonValue } from '../protocol/types';

/** The data key with all of them; a widget picks some by id. */
export const SHORTCUTS_KEY = 'shortcuts.list';

/** What the user gives a shortcut. */
export interface Shortcut {
  name: string;
  /** "Ctrl+Shift+M" (keys.ts). */
  keys: string;
  /** A picture of icons.ts; none: the key itself. */
  icon: string | null;
}

export interface PcShortcut extends Shortcut {
  id: string;
}

/** The shortcuts from a data value; null when there is none yet or the value is not a list. */
export function readShortcuts(value: JsonValue | undefined): PcShortcut[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap(item => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return [];
    const { id, name, keys, icon } = item;
    if (typeof id !== 'string' || typeof name !== 'string' || typeof keys !== 'string') return [];
    return [{ id, name, keys, icon: typeof icon === 'string' ? icon : null }];
  });
}

const ready = (name: string, keys: string, icon: string): Shortcut => ({ name, keys, icon });

/** Shortcuts to choose in the editor without typing: those of Windows and of most programs, browsers, slide shows and calls. */
export const READY_SHORTCUTS: readonly { group: string; shortcuts: readonly Shortcut[] }[] = [
  {
    group: 'Editing',
    shortcuts: [
      ready('Cut', 'Ctrl+X', 'cut'),
      ready('Copy', 'Ctrl+C', 'copy'),
      ready('Paste', 'Ctrl+V', 'paste'),
      ready('Undo', 'Ctrl+Z', 'undo'),
      ready('Redo', 'Ctrl+Y', 'redo'),
      ready('Select all', 'Ctrl+A', 'select'),
      ready('Find', 'Ctrl+F', 'find'),
      ready('Save', 'Ctrl+S', 'save'),
      ready('Print', 'Ctrl+P', 'print'),
    ],
  },
  {
    group: 'Windows',
    shortcuts: [
      ready('Screenshot', 'Shift+Win+S', 'screenshot'),
      ready('Show the desktop', 'Win+D', 'desktop'),
      ready('All windows', 'Win+Tab', 'windows'),
      ready('Clipboard history', 'Win+V', 'list'),
      ready('Emoji', 'Win+Period', 'smile'),
      ready('Files', 'Win+E', 'folder'),
      ready('Second screen', 'Win+P', 'screens'),
      ready('Settings', 'Win+I', 'settings'),
      ready('Task Manager', 'Ctrl+Shift+Esc', 'pulse'),
    ],
  },
  {
    group: 'Browser',
    shortcuts: [
      ready('New tab', 'Ctrl+T', 'add'),
      ready('Close the tab', 'Ctrl+W', 'close'),
      ready('Reopen the tab', 'Ctrl+Shift+T', 'undo'),
      ready('Next tab', 'Ctrl+Tab', 'next'),
      ready('Previous tab', 'Ctrl+Shift+Tab', 'previous'),
      ready('Refresh', 'F5', 'refresh'),
      ready('Full screen', 'F11', 'full-screen'),
    ],
  },
  {
    // The arrows: also in Google Slides, LibreOffice and a PDF, where Page Down can skip the animations.
    group: 'Slide show, with PowerPoint in front',
    shortcuts: [
      ready('Next slide', 'Right', 'next'),
      ready('Previous slide', 'Left', 'previous'),
      ready('Start the slide show', 'F5', 'present'),
      ready('Start from this slide', 'Shift+F5', 'play'),
      ready('Black screen', 'B', 'screen-off'),
      ready('End the slide show', 'Esc', 'close'),
    ],
  },
  {
    group: 'Calls, with their window in front',
    shortcuts: [
      ready('Teams: microphone', 'Ctrl+Shift+M', 'mic-off'),
      ready('Teams: camera', 'Ctrl+Shift+O', 'camera-off'),
      ready('Zoom: microphone', 'Alt+A', 'mic-off'),
      ready('Zoom: camera', 'Alt+V', 'camera-off'),
      ready('Google Meet: microphone', 'Ctrl+D', 'mic-off'),
      ready('Google Meet: camera', 'Ctrl+E', 'camera-off'),
      ready('Discord: microphone', 'Ctrl+Shift+M', 'mic-off'),
    ],
  },
];
