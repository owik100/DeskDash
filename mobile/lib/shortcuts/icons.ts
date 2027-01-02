/**
 * The pictures a keyboard shortcut can have, drawn for DeskDash: lines on a 24 x 24 field, in one color. The server keeps
 * only the name; one it got from a newer app, unknown here, is shown as the key itself.
 */
const MIC = 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3';
const CAMERA = 'M3 7h12.5v10H3z M15.5 11l5.5-3v8l-5.5-3';
const SCREEN = 'M3 4.5h18v12H3z M12 16.5v4 M8 20.5h8';
const SLASH = ' M4 3.5L20 20.5';

export const SHORTCUT_ICONS: Readonly<Record<string, { label: string; path: string }>> = {
  cut: { label: 'Scissors', path: 'M7 20.5a2.8 2.8 0 1 0 0-5.6a2.8 2.8 0 1 0 0 5.6 M17 20.5a2.8 2.8 0 1 0 0-5.6a2.8 2.8 0 1 0 0 5.6 M8.6 15.4L16.5 3.5 M15.4 15.4L7.5 3.5' },
  copy: { label: 'Two sheets', path: 'M9 8h11v12.5H9z M15 8V3.5H4V16h5' },
  paste: { label: 'Clipboard', path: 'M8.5 5H5v15.5h14V5h-3.5 M8.5 3.5h7V7h-7z M8.5 12h7 M8.5 16h4.5' },
  undo: { label: 'Back in a turn', path: 'M8.5 4.5L4 9l4.5 4.5 M4 9h10.5a5.25 5.25 0 0 1 0 10.5H9' },
  redo: { label: 'On in a turn', path: 'M15.5 4.5L20 9l-4.5 4.5 M20 9H9.5a5.25 5.25 0 0 0 0 10.5H15' },
  save: { label: 'Disk', path: 'M4 4h12.5L20 7.5V20H4z M8 4v5h7V4 M7.5 20v-6.5h9V20' },
  find: { label: 'Magnifying glass', path: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13 M15.2 15.2L20.5 20.5' },
  select: { label: 'Selection', path: 'M4 7V4h3 M17 4h3v3 M20 17v3h-3 M7 20H4v-3 M11 4h2 M11 20h2 M4 11v2 M20 11v2 M8.5 8.5h7v7h-7z' },
  print: { label: 'Printer', path: 'M7 9V3.5h10V9 M7 17H3.5V9h17v8H17 M7 14h10v6.5H7z' },
  screenshot: { label: 'Screenshot', path: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 8.5v7 M8.5 12h7' },
  desktop: { label: 'Monitor', path: SCREEN },
  present: { label: 'Slide show', path: SCREEN + ' M10.3 7.7v5.6l4.6-2.8z' },
  'screen-off': { label: 'Screen off', path: SCREEN + SLASH },
  windows: { label: 'Windows', path: 'M3.5 9h11v11h-11z M9 9V4h11.5v11h-6 M3.5 12.5h11' },
  screens: { label: 'Two screens', path: 'M3 4.5h12V13H3z M18.5 9H21v10.5H9V16.5' },
  list: { label: 'List', path: 'M8.5 6H20 M8.5 12H20 M8.5 18H20 M4 6h.01 M4 12h.01 M4 18h.01' },
  pulse: { label: 'Pulse', path: 'M3 12h4l3-7.5l4.5 15l3-7.5H21' },
  settings: { label: 'Settings', path: 'M4 7h9 M18 7h2 M15.5 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5 M4 17h2 M11 17h9 M8.5 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5' },
  smile: { label: 'Smile', path: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17 M8.5 14a4.3 4.3 0 0 0 7 0 M9 9.5h.01 M15 9.5h.01' },
  mic: { label: 'Microphone', path: MIC },
  'mic-off': { label: 'Microphone off', path: MIC + SLASH },
  camera: { label: 'Camera', path: CAMERA },
  'camera-off': { label: 'Camera off', path: CAMERA + SLASH },
  headphones: { label: 'Headphones', path: 'M4 15v-3a8 8 0 0 1 16 0v3 M4 14h3.5v6h-2A1.5 1.5 0 0 1 4 18.5z M20 14h-3.5v6h2a1.5 1.5 0 0 0 1.5-1.5z' },
  play: { label: 'Play', path: 'M7 4.5v15l12.5-7.5z' },
  record: { label: 'Record', path: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16 M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5' },
  add: { label: 'Plus', path: 'M12 5v14 M5 12h14' },
  close: { label: 'Cross', path: 'M6 6l12 12 M18 6L6 18' },
  previous: { label: 'Arrow left', path: 'M19 12H5 M11 6l-6 6l6 6' },
  next: { label: 'Arrow right', path: 'M5 12h14 M13 6l6 6l-6 6' },
  refresh: { label: 'Refresh', path: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9 M19.5 4v5h-5' },
  'full-screen': { label: 'Full screen', path: 'M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7' },
  folder: { label: 'Folder', path: 'M3.5 18.5v-13H9L11 8h9.5v10.5z' },
  code: { label: 'Code', path: 'M8.5 7l-5 5l5 5 M15.5 7l5 5l-5 5 M13.5 5l-3 14' },
  bolt: { label: 'Lightning', path: 'M13 3L5 13.5h6L10.5 21L19 10.5h-6z' },
  star: { label: 'Star', path: 'M12 3.5l2.6 5.4l5.9.8l-4.3 4.1l1.1 5.9L12 16.8l-5.3 2.9l1.1-5.9l-4.3-4.1l5.9-.8z' },
};

/** What to draw for the icon of a shortcut; undefined for none, and for one this app does not know. */
export const shortcutIconPath = (icon: string | null | undefined): string | undefined =>
  icon && Object.hasOwn(SHORTCUT_ICONS, icon) ? SHORTCUT_ICONS[icon].path : undefined;
