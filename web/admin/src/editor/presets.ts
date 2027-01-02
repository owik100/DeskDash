/**
 * The ready-made widgets the editor offers, made from the server's catalog: one entry per piece of data ("CPU ›
 * Usage", "GPU 0 · RTX 4060 › Temperature", "Audio › Volume"), in the form that usually suits it (a gauge for a
 * percentage, a slider for the volume) with fitting options. The form is changed afterwards in the widget's Kind
 * field. Keys with nothing ready-made are offered as plain values. Tested with node --test.
 */
import type { Catalog, CapabilityState, CatalogKey } from '@protocol/types';

import { findWidgetKind, isCalendarKey, isChannelKey, isFeedKey, isRateKey } from '../../../../mobile/lib/protocol/widget-kinds.ts';
import { APPS_KEY } from '../../../../mobile/lib/apps/apps.ts';
import { SHORTCUTS_KEY } from '../../../../mobile/lib/shortcuts/shortcuts.ts';
import { SESSIONS_KEY } from '../../../../mobile/lib/ai-sessions/sessions.ts';
import { OBS_KEY } from '../../../../mobile/lib/obs/obs.ts';
import { PlanServices, planServiceOf } from '../../../../mobile/lib/plan-limits/services.ts';
import type { NewWidget } from './model.ts';

/** Where a widget's data comes from: the parts of the list. The PC fetches the Online data; a Device widget needs nothing from it. */
export type PresetSource = 'PC' | 'Online' | 'Device';

export interface Preset {
  /** Stable within one catalog: the data key, e.g. "cpu.usage", or the main key of a control. */
  id: string;
  source: PresetSource;
  /** The heading it is listed under: "CPU", "GPU 0 · RTX 4060", "Memory", "Audio", "Time", "Reminders" or "Other". */
  group: string;
  /** Its name within the group, e.g. "Usage". */
  label: string;
  description?: string;
  /** The worst state of the data and actions it uses: a widget that needs setup still can be added. */
  state: CapabilityState;
  reason?: string;
  /** With needsSetup: what the user does to make it work (from the catalog). */
  steps?: string[];
  widget: NewWidget;
}

/**
 * The ready-made widgets of data from the internet whose keys are not in the catalog: the city, the pair, the feed, the channel or the calendar is chosen in
 * the widget.
 * The limits of the AI plans are in the catalog, so they come from presetsFrom.
 */
export const ONLINE_PRESETS: readonly Preset[] = [
  {
    id: 'online.weather',
    source: 'Online',
    group: 'Weather',
    label: 'Weather',
    description: findWidgetKind('weather')?.description,
    state: 'available',
    widget: { kind: 'weather', bind: {} },
  },
  {
    id: 'online.air',
    source: 'Online',
    group: 'Weather',
    label: 'Air quality',
    description: findWidgetKind('air')?.description,
    state: 'available',
    widget: { kind: 'air', bind: {} },
  },
  {
    id: 'online.currency',
    source: 'Online',
    group: 'Rates',
    label: 'Currency',
    description: 'What a currency costs in another one, by the European Central Bank, and a chart of up to a year.',
    state: 'available',
    widget: { kind: 'rate', bind: { value: 'currency.eur_usd.rate' } },
  },
  {
    id: 'online.crypto',
    source: 'Online',
    group: 'Rates',
    label: 'Cryptocurrency',
    description: 'What a cryptocurrency costs now, and a chart from 24 hours up to a year.',
    state: 'available',
    widget: { kind: 'rate', bind: { value: 'crypto.bitcoin_usd.rate' } },
  },
  {
    id: 'online.feed',
    source: 'Online',
    group: 'News',
    label: 'News feed',
    description: findWidgetKind('feed')?.description,
    state: 'available',
    widget: { kind: 'feed', bind: {} },
  },
  {
    id: 'online.channel',
    source: 'Online',
    group: 'Channels',
    label: 'YouTube channel',
    description: findWidgetKind('channel')?.description,
    state: 'available',
    widget: { kind: 'channel', bind: {} },
  },
  {
    id: 'online.twitch',
    source: 'Online',
    group: 'Channels',
    label: 'Twitch channel',
    description: findWidgetKind('twitch')?.description,
    state: 'available',
    widget: { kind: 'twitch', bind: {} },
  },
  {
    id: 'online.calendar',
    source: 'Online',
    group: 'Calendar',
    label: 'Calendar',
    description: findWidgetKind('calendar')?.description,
    state: 'available',
    // A month from the start, without calendars too; it stays one when the first is added.
    widget: { kind: 'calendar', bind: {}, config: { look: 'month' } },
  },
];

/** The PC's mouse: no data of the catalog. Offered where the PC takes keys: it takes the mouse there too. */
const TOUCHPAD: Preset = {
  id: 'pc.touchpad',
  source: 'PC',
  group: 'Mouse',
  label: 'Touchpad',
  description: findWidgetKind('touchpad')?.description,
  state: 'available',
  widget: { kind: 'touchpad', bind: {} },
};

/** The ready-made widgets that live on the device: there whatever the PC has, also when its catalog did not load. */
export const DEVICE_PRESETS: readonly Preset[] = [
  {
    id: 'device.clock',
    source: 'Device',
    group: 'Time',
    label: 'Clock',
    description: findWidgetKind('clock')?.description,
    state: 'available',
    widget: { kind: 'clock', bind: {} },
  },
  {
    id: 'device.stopwatch',
    source: 'Device',
    group: 'Time',
    label: 'Stopwatch',
    description: findWidgetKind('stopwatch')?.description,
    state: 'available',
    widget: { kind: 'stopwatch', bind: {} },
  },
  {
    id: 'device.timer',
    source: 'Device',
    group: 'Time',
    label: 'Timer',
    description: findWidgetKind('timer')?.description,
    state: 'available',
    widget: { kind: 'timer', bind: {} },
  },
  {
    id: 'device.pomodoro',
    source: 'Device',
    group: 'Time',
    label: 'Pomodoro',
    description: findWidgetKind('pomodoro')?.description,
    state: 'available',
    widget: { kind: 'pomodoro', bind: {} },
  },
  {
    id: 'device.water',
    source: 'Device',
    group: 'Reminders',
    label: 'Drink water',
    description: 'A glass that fills up to eight a day, with a reminder every hour from 9 to 17. Works with the PC off.',
    state: 'available',
    widget: { kind: 'reminder', bind: {}, config: { text: 'Drink water', picture: 'glass', goal: 8 } },
  },
  {
    id: 'device.stretch',
    source: 'Device',
    group: 'Reminders',
    label: 'Stretch',
    description: 'A reminder to get up and stretch every 45 minutes from 9 to 17, Monday to Friday, with 20 seconds counted down. Works with the PC off.',
    state: 'available',
    widget: { kind: 'reminder', bind: {}, config: { text: 'Stretch', picture: 'stretch', every: 45, takes: 20, days: 'weekdays' } },
  },
  {
    id: 'device.reminder',
    source: 'Device',
    group: 'Reminders',
    label: 'Custom reminder',
    description: findWidgetKind('reminder')?.description,
    state: 'available',
    widget: { kind: 'reminder', bind: {} },
  },
];

/**
 * The ready-made widget this one came from, for Reset: the one of its data; for an Online widget the one of its kind,
 * with the name of the city it shows, as the city stays; for a Device widget the one of its kind, and of its picture
 * where a kind has several (the reminders). An apps widget keeps its apps, one of shortcuts its shortcuts.
 */
export function startOf(presets: readonly Preset[], widget: NewWidget): NewWidget | undefined {
  const online = ONLINE_PRESETS.find(p => p.widget.kind === widget.kind)?.widget;
  if (online) return widget.config?.place === undefined ? online : { ...online, config: { ...online.config, place: widget.config.place } };
  const key = widget.bind.value;
  if (key) {
    const ready = presets.find(p => p.id === key)?.widget;
    const kept = Object.fromEntries(Object.entries(widget.config ?? {}).filter(([name]) => name === 'apps' || name === 'shortcuts'));
    return ready && Object.keys(kept).length > 0 ? { ...ready, config: { ...ready.config, ...kept } } : ready;
  }
  return [TOUCHPAD, ...DEVICE_PRESETS].find(p => p.widget.kind === widget.kind && p.widget.config?.picture === widget.config?.picture)?.widget;
}

/** The heading of a widget on a page, for its icon: its data's area, or the Online or Device heading of its kind. */
export function widgetGroup(widget: NewWidget): string {
  const key = widget.bind.value;
  return (key ? undefined : [TOUCHPAD, ...ONLINE_PRESETS, ...DEVICE_PRESETS].find(p => p.widget.kind === widget.kind)?.group) ?? keyGroup(key ?? '');
}

const ORDER: CapabilityState[] = ['available', 'needsSetup', 'unsupported'];

/**
 * @param gpuNames Card names by index ("0" → "NVIDIA GeForce RTX 4060"), from the gpu.N.name values; used in the
 * headings so it is clear which card a widget shows.
 */
export function presetsFrom(catalog: Pick<Catalog, 'keys' | 'actions'>, gpuNames: Readonly<Record<string, string>> = {}): Preset[] {
  const keys = new Map(catalog.keys.map(k => [k.key, k]));
  const actions = new Map(catalog.actions.map(a => [a.id, a]));
  const used = new Set<string>();
  const presets: Preset[] = [];

  const groupOf = (key: string) => keyGroup(key, gpuNames);

  /** Adds an entry when every key and action it uses is in the catalog (extra data aside, see reading). */
  const add = (id: string, label: string, widget: NewWidget) => {
    const targets = Object.entries(widget.bind)
      .filter(([slot]) => !DETAIL_SLOTS.includes(slot))
      .map(([, target]) => target);
    const items = targets.map(t => keys.get(t) ?? actions.get(t));
    if (items.some(item => !item)) return;
    targets.forEach(t => used.add(t));
    const worst = items.reduce((w, item) => (ORDER.indexOf(item!.state) > ORDER.indexOf(w!.state) ? item : w), items[0])!;
    const main = keys.get(widget.bind.value ?? '') ?? items[0]!;
    presets.push({
      id,
      source: planServiceOf(id) ? 'Online' : 'PC',
      group: groupOf(id),
      label,
      description: main.description,
      state: worst.state,
      reason: worst.reason,
      ...(worst.steps ? { steps: worst.steps } : {}),
      widget,
    });
  };

  /** A reading in the form that suits its data, with the extra data that goes with it when the PC has it. */
  const reading = (key: string, label: string, title?: string, kind?: 'value') => {
    const info = keys.get(key);
    if (!info) return;
    const widget = kind ? { kind, ...(title ? { title } : {}), bind: { value: key } } : readingWidget(info, title);
    extraFor(key)
      .filter(extra => keys.has(extra))
      .slice(0, DETAIL_SLOTS.length)
      .forEach((extra, i) => (widget.bind = { ...widget.bind, [DETAIL_SLOTS[i]]: extra }));
    add(key, label, widget);
  };

  reading('cpu.usage', 'Usage', 'CPU');
  reading('cpu.temp', 'Temperature', 'CPU temp');
  reading('cpu.power', 'Power', 'CPU power');
  reading('cpu.fan', 'Fan', 'CPU fan');

  // Each card: its usage, temperature, video memory, power and fan.
  const gpus = [...new Set([...keys.keys()].map(k => /^gpu\.(\d+)\./.exec(k)?.[1]).filter((i): i is string => i !== undefined))].sort(
    (a, b) => Number(a) - Number(b),
  );
  for (const index of gpus) {
    reading(`gpu.${index}.usage`, 'Usage', `GPU ${index}`);
    reading(`gpu.${index}.temp`, 'Temperature', `GPU ${index} temp`);
    reading(`gpu.${index}.memory.usage`, 'Memory', `GPU ${index} memory`);
    reading(`gpu.${index}.memory.used`, 'Memory used', `GPU ${index} memory used`);
    reading(`gpu.${index}.memory.total`, 'Memory total', `GPU ${index} memory total`);
    reading(`gpu.${index}.power`, 'Power', `GPU ${index} power`);
    reading(`gpu.${index}.fan.percent`, 'Fan', `GPU ${index} fan`);
    reading(`gpu.${index}.fan.rpm`, 'Fan speed', `GPU ${index} fan speed`);
  }

  reading('ram.usage', 'RAM usage', 'RAM');

  add('audio.volume', 'Volume', { kind: 'slider', title: 'Volume', bind: { value: 'audio.volume', set: 'audio.setVolume' } });
  add('audio.muted', 'Mute', {
    kind: 'toggle',
    title: 'Sound',
    bind: { value: 'audio.muted', set: 'audio.setMute' },
    config: { onLabel: 'Muted', offLabel: 'On' },
  });
  add('audio.device', 'Output', {
    kind: 'select',
    title: 'Output',
    bind: { options: 'audio.devices', value: 'audio.device', set: 'audio.setDefaultDevice' },
  });

  // The microphone like the output, its mute first: what a call needs at hand.
  add('mic.muted', 'Mute', {
    kind: 'toggle',
    title: 'Mic',
    bind: { value: 'mic.muted', set: 'mic.setMute' },
    config: { onLabel: 'Muted', offLabel: 'On' },
  });
  add('mic.volume', 'Volume', { kind: 'slider', title: 'Mic volume', bind: { value: 'mic.volume', set: 'mic.setVolume' } });
  add('mic.device', 'Input', {
    kind: 'select',
    title: 'Mic input',
    bind: { options: 'mic.devices', value: 'mic.device', set: 'mic.setDefaultDevice' },
  });

  // What plays; the card adds the PC's volume itself when the PC has one.
  add('media.now', 'Now playing', { kind: 'media', bind: { value: 'media.now' } });

  // Their data is not in the catalog, only what can be done with it.
  const addByAction = (id: string, key: string, kind: string, label: string) => {
    const does = actions.get(id);
    if (!does) return;
    const { state, reason } = does;
    presets.push({ id: key, source: 'PC', group: groupOf(key), label, description: findWidgetKind(kind)?.description, state, reason, widget: { kind, bind: { value: key } } });
  };
  addByAction('apps.open', APPS_KEY, 'apps', 'Open apps');
  addByAction('shortcuts.press', SHORTCUTS_KEY, 'shortcuts', 'Keyboard shortcuts, cut, copy and paste');
  if (actions.has('shortcuts.press')) presets.push(TOUCHPAD);
  addByAction('obs.setRecord', OBS_KEY, 'obs', 'Recording, stream, scenes and sound');

  reading('net.down', 'Download', '↓ Download');
  reading('net.up', 'Upload', '↑ Upload');
  reading('net.ping.time', 'Ping', 'Ping');

  // Each drive: its space on a ring, its activity as a number with read and write under it.
  const drives = [...keys.keys()]
    .map(k => /^disk\.([a-z])\.usage$/.exec(k)?.[1])
    .filter((letter): letter is string => letter !== undefined)
    .sort();
  for (const letter of drives) {
    reading(`disk.${letter}.usage`, 'Usage', `${letter.toUpperCase()}:`);
    reading(`disk.${letter}.active`, 'Activity', `${letter.toUpperCase()}: activity`, 'value');
  }

  add(SESSIONS_KEY, 'Claude Code, Codex and OpenCode sessions', { kind: 'sessions', title: 'AI sessions', bind: { value: SESSIONS_KEY } });

  add('claude.limits', 'Limits', { kind: 'claude', title: 'Claude used', bind: { value: 'claude.limits' } });
  reading('claude.5h.used', '5-hour limit used', 'Claude 5h');
  reading('claude.7d.used', '7-day limit used', 'Claude 7d');

  add('codex.limits', 'Limits', { kind: 'codex', title: 'Codex used', bind: { value: 'codex.limits' } });
  reading('codex.5h.used', '5-hour limit used', 'Codex 5h');
  reading('codex.7d.used', '7-day limit used', 'Codex 7d');
  reading('codex.30d.used', '30-day limit used (free plan)', 'Codex 30d');

  add('opencode.limits', 'Limits', { kind: 'opencode', title: 'OpenCode used', bind: { value: 'opencode.limits' } });
  reading('opencode.5h.used', '5-hour limit used', 'OpenCode 5h');
  reading('opencode.7d.used', '7-day limit used', 'OpenCode 7d');
  reading('opencode.30d.used', 'Monthly limit used', 'OpenCode 30d');

  reading('system.uptime', 'Uptime', 'Uptime', 'value');
  reading('battery.level', 'Level', 'Battery');
  reading('battery.remaining', 'Time left', 'Battery time', 'value');
  reading('battery.plugged', 'Plugged in', 'Power', 'value');

  // The rest under its area, named by the key; lists have no widget of their own yet.
  for (const info of catalog.keys) {
    if (used.has(info.key) || info.type === 'list') continue;
    const group = groupOf(info.key);
    // Under its area by the rest of the key, starting with a capital, dots as spaces ("memory.used" → "Memory used");
    // under Other by the key.
    const rest = info.key.replace(/^(gpu\.\d+|disk\.[a-z]|cpu|ram|audio|mic|media|net|system|battery)\./, '').replaceAll('.', ' ');
    const label = group === 'Other' ? info.key : rest.charAt(0).toUpperCase() + rest.slice(1);
    // A drive's other data is titled with its letter ("C: free"): several drives' cards look alike otherwise. The
    // ping's by the ping ("Ping loss").
    const drive = /^disk\.([a-z])\./.exec(info.key);
    const title = drive ? `${drive[1].toUpperCase()}: ${rest}` : info.key.startsWith('net.ping.') ? label : undefined;
    add(info.key, label, readingWidget(info, title));
  }

  // Under their headings, in the order the headings first came.
  const groups = [...new Set(presets.map(p => p.group))];
  const rank = (group: string) => (group === 'Other' ? groups.length : groups.indexOf(group));
  return presets
    .map((preset, index) => ({ preset, index }))
    .sort((a, b) => rank(a.preset.group) - rank(b.preset.group) || a.index - b.index)
    .map(item => item.preset);
}

/**
 * The heading a key is listed under: "CPU", "GPU 0 · RTX 4060" (by the card names of gpuNames), "Memory", "Audio",
 * "Microphone", "Media", "Network", "Disk C:", "System", "Battery" or "Other".
 */
export function keyGroup(key: string, gpuNames: Readonly<Record<string, string>> = {}): string {
  const gpu = /^gpu\.(\d+)\./.exec(key);
  if (gpu) {
    const name = gpuNames[gpu[1]];
    return name ? `GPU ${gpu[1]} · ${shortCardName(name)}` : `GPU ${gpu[1]}`;
  }
  if (key.startsWith('cpu.')) return 'CPU';
  if (key.startsWith('ram.')) return 'Memory';
  if (key.startsWith('audio.')) return 'Audio';
  if (key.startsWith('mic.')) return 'Microphone';
  if (key.startsWith('media.')) return 'Media';
  if (key === APPS_KEY) return 'Apps';
  if (key === SHORTCUTS_KEY) return 'Shortcuts';
  if (key === OBS_KEY) return 'OBS';
  if (key === SESSIONS_KEY) return 'AI sessions';
  if (key.startsWith('net.')) return 'Network';
  const disk = /^disk\.([a-z])\./.exec(key);
  if (disk) return `Disk ${disk[1].toUpperCase()}:`;
  if (key.startsWith('system.')) return 'System';
  if (key.startsWith('battery.')) return 'Battery';
  if (key.startsWith('weather.') || key.startsWith('air.')) return 'Weather';
  if (isRateKey(key)) return 'Rates';
  if (isFeedKey(key)) return 'News';
  if (isChannelKey(key)) return 'Channels';
  if (isCalendarKey(key)) return 'Calendar';
  const service = planServiceOf(key);
  return service ? PlanServices[service].name : 'Other';
}

/** The area of a heading, for its icon: "GPU 0 · RTX 4060" → gpu, "Disk C:" → disk; other for Other and the unknown. */
export type Area = 'cpu' | 'gpu' | 'memory' | 'audio' | 'microphone' | 'media' | 'apps' | 'shortcuts' | 'mouse' | 'obs' | 'sessions' | 'network' | 'disk' | 'system' | 'battery' | 'weather' | 'rates' | 'news' | 'channels' | 'calendar' | 'claude' | 'codex' | 'opencode' | 'time' | 'reminders' | 'other';

export function areaOf(group: string): Area {
  if (group === 'CPU') return 'cpu';
  if (group.startsWith('GPU')) return 'gpu';
  if (group === 'Memory') return 'memory';
  if (group === 'Audio') return 'audio';
  if (group === 'Microphone') return 'microphone';
  if (group === 'Media') return 'media';
  if (group === 'Apps') return 'apps';
  if (group === 'Shortcuts') return 'shortcuts';
  if (group === 'Mouse') return 'mouse';
  if (group === 'OBS') return 'obs';
  if (group === 'AI sessions') return 'sessions';
  if (group === 'Network') return 'network';
  if (group.startsWith('Disk ')) return 'disk';
  if (group === 'System') return 'system';
  if (group === 'Battery') return 'battery';
  if (group === 'Weather') return 'weather';
  if (group === 'Rates') return 'rates';
  if (group === 'News') return 'news';
  if (group === 'Channels') return 'channels';
  if (group === 'Calendar') return 'calendar';
  if (group === 'Claude') return 'claude';
  if (group === 'Codex') return 'codex';
  if (group === 'OpenCode') return 'opencode';
  if (group === 'Time') return 'time';
  if (group === 'Reminders') return 'reminders';
  return 'other';
}

/**
 * Whether a heading of the widget list shows its widgets: closed at the start, so the list stays short as the data
 * grows; open when the user opened it, and every heading open while searching, as the search shows what it found.
 */
export function groupExpanded(group: string, query: string, open: ReadonlySet<string>): boolean {
  return query.trim() !== '' || open.has(group);
}

/** Keys under one heading. */
export interface KeyGroup<K> {
  group: string;
  keys: K[];
}

/**
 * Keys under their headings in the order of the ready-made list: CPU, the GPUs by number, Memory, Audio, Microphone, Media, Network, the
 * drives by letter, System, Battery, AI sessions, Claude, Codex, OpenCode, then any other heading and Other last; within a heading in the catalog's order. With `first` (the main data of a widget, for
 * its extra data) the heading of that key comes first.
 */
export function groupedKeys<K extends Pick<CatalogKey, 'key'>>(
  keys: readonly K[],
  gpuNames: Readonly<Record<string, string>> = {},
  first?: string,
): KeyGroup<K>[] {
  const firstGroup = first === undefined ? undefined : keyGroup(first, gpuNames);
  const rank = (key: string) => {
    if (keyGroup(key, gpuNames) === firstGroup) return -1;
    const gpu = /^gpu\.(\d+)\./.exec(key);
    if (gpu) return 1 + Number(gpu[1]) / 1000;
    if (key.startsWith('cpu.')) return 0;
    if (key.startsWith('ram.')) return 2;
    if (key.startsWith('audio.')) return 3;
    if (key.startsWith('mic.')) return 3.5;
    if (key.startsWith('media.')) return 3.7;
    if (key.startsWith('net.')) return 4;
    const disk = /^disk\.([a-z])\./.exec(key);
    if (disk) return 5 + disk[1].charCodeAt(0) / 1000;
    if (key.startsWith('system.')) return 6;
    if (key.startsWith('battery.')) return 7;
    if (key === SESSIONS_KEY) return 7.4;
    const service = planServiceOf(key);
    if (service) return 7.5 + Object.keys(PlanServices).indexOf(service) / 100;
    return 8;
  };
  const groups = new Map<string, { group: string; rank: number; keys: K[] }>();
  for (const k of keys) {
    const group = keyGroup(k.key, gpuNames);
    const entry = groups.get(group) ?? { group, rank: rank(k.key), keys: [] };
    entry.keys.push(k);
    groups.set(group, entry);
  }
  return [...groups.values()].sort((a, b) => a.rank - b.rank).map(({ group, keys: list }) => ({ group, keys: list }));
}

/**
 * The groups with only the keys that match what was typed: every word somewhere in the key, its description or its
 * heading, case aside ("temp", "gpu 0", "rtx", "memory in use"); headings left empty go. Nothing typed: all.
 */
export function searchGroups<K extends { key: string; label?: string; description?: string }>(
  groups: readonly KeyGroup<K>[],
  query: string,
): KeyGroup<K>[] {
  if (query.trim() === '') return [...groups];
  return groups
    .map(g => ({ group: g.group, keys: g.keys.filter(k => matches(`${k.key} ${k.label ?? ''} ${k.description ?? ''} ${g.group}`, query)) }))
    .filter(g => g.keys.length > 0);
}

/**
 * The ready-made widgets that match what was typed: every word somewhere in the name, the heading, the data key, its
 * description or the kind ("gpu temp", "rtx", "volume", "slider"), case aside. Nothing typed: all, in their order.
 */
export function searchPresets(presets: readonly Preset[], query: string): Preset[] {
  return presets.filter(p => matches(`${p.label} ${p.group} ${p.id} ${p.description ?? ''} ${p.widget.kind}`, query));
}

/** Whether every word of the query is somewhere in the text, case aside; an empty query matches everything. */
function matches(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => lower.includes(word));
}

/** Bind slots of a widget's extra data (lib/protocol/widget-kinds.ts). */
const DETAIL_SLOTS = ['detail1', 'detail2'];

/**
 * The extra data a new widget of the key starts with: RAM usage with the GBs that make the percentage clear, the
 * download with the upload, a card's video memory with its GBs, a drive's space with what is free and its activity with read and write. A
 * CPU or GPU starts without its temperature (user's decision 2026-12-11): that is other data, added when wanted.
 */
function extraFor(key: string): string[] {
  if (key === 'ram.usage') return ['ram.used', 'ram.total'];
  if (key === 'net.down') return ['net.up'];
  if (key === 'net.ping.time') return ['net.ping.loss'];
  const gpu = /^gpu\.(\d+)\.memory\.usage$/.exec(key);
  if (gpu) return [`gpu.${gpu[1]}.memory.used`, `gpu.${gpu[1]}.memory.total`];
  const fan = /^gpu\.(\d+)\.fan\.percent$/.exec(key);
  if (fan) return [`gpu.${fan[1]}.fan.rpm`];
  const disk = /^disk\.([a-z])\.(usage|active)$/.exec(key);
  if (disk) return disk[2] === 'usage' ? [`disk.${disk[1]}.free`] : [`disk.${disk[1]}.read`, `disk.${disk[1]}.write`];
  if (key === 'battery.level') return ['battery.remaining', 'battery.plugged'];
  return [];
}

/** Warning and critical levels a new widget of the key starts with; everything else starts without. */
const LEVELS: { match: RegExp; warning: number; critical: number }[] = [
  { match: /^cpu\.usage$/, warning: 80, critical: 95 },
  { match: /^ram\.usage$/, warning: 85, critical: 95 },
  { match: /^gpu\.\d+\.(memory\.)?usage$/, warning: 90, critical: 98 },
  { match: /^(cpu|gpu\.\d+)\.temp$/, warning: 80, critical: 90 },
  { match: /^disk\.[a-z]\.usage$/, warning: 85, critical: 95 },
  // A ping: noticeable in games from about 80 ms, bad from 150; pings lost now and then, or many.
  { match: /^net\.ping\.time$/, warning: 80, critical: 150 },
  { match: /^net\.ping\.loss$/, warning: 5, critical: 20 },
];

/** Keys whose new value widget starts with its chart: the jumps are what the reading is about. */
const WITH_CHART = /^(net\.ping\.time|cpu\.(power|fan)|gpu\.\d+\.power)$/;

/** The warning and critical levels a widget of the key starts with (e.g. 80/95 for cpu.usage); none for other keys. */
export function startLevels(key: string): { warning: number; critical: number } | undefined {
  const levels = LEVELS.find(l => l.match.test(key));
  return levels && { warning: levels.warning, critical: levels.critical };
}

/**
 * A reading in the form that suits it: a number with a known range (a percentage, a temperature, memory in use up to
 * its total) on a gauge, anything else as a value; with starting levels when the key has them, and its chart on when
 * the key is one whose jumps matter (WITH_CHART).
 */
function readingWidget(info: CatalogKey, title?: string): NewWidget {
  const bind = { value: info.key };
  const titled = title ? { title } : {};
  const levels = info.type === 'number' ? startLevels(info.key) : undefined;
  const options: Record<string, number | boolean> = { ...levels };
  if (info.type === 'number' && WITH_CHART.test(info.key)) options.chart = true;
  const config = Object.keys(options).length > 0 ? { config: options } : {};
  const ranged = info.unit === '%' || info.unit === '°C' || info.maxKey !== undefined;
  if (info.type === 'number' && ranged) return { kind: 'gauge', ...titled, bind, ...config };
  return { kind: 'value', ...titled, bind, ...config };
}

/** "NVIDIA GeForce RTX 4060" → "RTX 4060": the part that tells cards apart. */
export function shortCardName(name: string): string {
  return name.replace(/^(NVIDIA|AMD|Intel(\(R\))?)\s+/i, '').replace(/^(GeForce|Radeon|Arc)\s+/i, '').trim() || name;
}
