import type { JsonValue } from '../protocol/types';
import { SHORTCUTS_KEY, type PcShortcut } from '../shortcuts/shortcuts.ts';

/** The shortcuts of the demo's PC, as the server's shortcuts.list. Nothing is pressed. */
export const DEMO_SHORTCUTS: readonly PcShortcut[] = [
  { id: 'demo-k1', name: 'Cut', keys: 'Ctrl+X', icon: 'cut' },
  { id: 'demo-k2', name: 'Copy', keys: 'Ctrl+C', icon: 'copy' },
  { id: 'demo-k3', name: 'Paste', keys: 'Ctrl+V', icon: 'paste' },
  { id: 'demo-k4', name: 'Undo', keys: 'Ctrl+Z', icon: 'undo' },
  { id: 'demo-k5', name: 'Redo', keys: 'Ctrl+Y', icon: 'redo' },
  { id: 'demo-k6', name: 'Save', keys: 'Ctrl+S', icon: 'save' },
  { id: 'demo-k7', name: 'Screenshot', keys: 'Shift+Win+S', icon: 'screenshot' },
  { id: 'demo-k8', name: 'Show the desktop', keys: 'Win+D', icon: 'desktop' },
  { id: 'demo-k9', name: 'Microphone', keys: 'Ctrl+Shift+M', icon: 'mic-off' },
  { id: 'demo-k10', name: 'Camera', keys: 'Ctrl+Shift+O', icon: 'camera-off' },
  { id: 'demo-k11', name: 'Run the code', keys: 'F5', icon: null },
];

/** shortcuts.list; undefined for any other key. */
export const demoShortcuts = (key: string): JsonValue | undefined => (key === SHORTCUTS_KEY ? DEMO_SHORTCUTS.map(s => ({ ...s })) : undefined);
