/**
 * The ready-made widgets the editor offers ("CPU usage", "GPU 0 temperature, RTX 4060", "Volume"), made from the
 * server's catalog: each sets the kind, the data and actions, and options that suit them. Everything can be changed
 * afterwards. Keys with no ready-made widget are offered as plain values. Tested with node --test.
 */
import type { Catalog, CapabilityState } from '@protocol/types';

import type { NewWidget } from './model.ts';

export interface Preset {
  /** Stable within one catalog, e.g. "cpu.usage" or "audio.volume". */
  id: string;
  label: string;
  group: 'CPU' | 'GPU' | 'Memory' | 'Audio' | 'Other';
  widget: NewWidget;
  description?: string;
  /** The worst state of the data and actions it uses: a widget that needs setup still can be added. */
  state: CapabilityState;
  reason?: string;
}

const GROUPS: { prefix: string; group: Preset['group'] }[] = [
  { prefix: 'cpu.', group: 'CPU' },
  { prefix: 'gpu.', group: 'GPU' },
  { prefix: 'ram.', group: 'Memory' },
  { prefix: 'audio.', group: 'Audio' },
];

const groupOf = (key: string): Preset['group'] => GROUPS.find(g => key.startsWith(g.prefix))?.group ?? 'Other';

const ORDER: CapabilityState[] = ['available', 'needsSetup', 'unsupported'];

/**
 * @param gpuNames Card names by index ("0" → "NVIDIA GeForce RTX 4060"), from the gpu.N.name values; used in labels
 * so it is clear which card a widget shows.
 */
export function presetsFrom(catalog: Pick<Catalog, 'keys' | 'actions'>, gpuNames: Readonly<Record<string, string>> = {}): Preset[] {
  const keys = new Map(catalog.keys.map(k => [k.key, k]));
  const actions = new Map(catalog.actions.map(a => [a.id, a]));
  const used = new Set<string>();
  const presets: Preset[] = [];

  /** Adds a preset when every key and action it uses is in the catalog. */
  const add = (id: string, label: string, widget: NewWidget) => {
    const targets = Object.values(widget.bind);
    const items = targets.map(t => keys.get(t) ?? actions.get(t));
    if (items.some(item => !item)) return;
    targets.forEach(t => used.add(t));
    const worst = items.reduce((w, item) => (ORDER.indexOf(item!.state) > ORDER.indexOf(w!.state) ? item : w), items[0])!;
    const main = keys.get(widget.bind.value ?? '') ?? items[0]!;
    presets.push({
      id,
      label,
      group: groupOf(targets[0]),
      widget,
      description: main.description,
      state: worst.state,
      reason: worst.reason,
    });
  };

  add('cpu.usage', 'CPU usage', { kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage' } });
  add('cpu.temp', 'CPU temperature', {
    kind: 'gauge',
    title: 'CPU temp',
    bind: { value: 'cpu.temp' },
    config: { unit: '°C' },
  });
  add('ram.usage', 'RAM usage', { kind: 'gauge', title: 'RAM', bind: { value: 'ram.usage' } });

  const gpus = [...keys.keys()]
    .map(k => /^gpu\.(\d+)\.(usage|temp)$/.exec(k))
    .filter((m): m is RegExpExecArray => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]) || a[2].localeCompare(b[2]) * -1);
  for (const [key, index, what] of gpus) {
    const card = gpuNames[index] ? `, ${shortCardName(gpuNames[index])}` : '';
    if (what === 'usage') {
      add(key, `GPU ${index} usage${card}`, { kind: 'gauge', title: `GPU ${index}`, bind: { value: key } });
    } else {
      add(key, `GPU ${index} temperature${card}`, {
        kind: 'gauge',
        title: `GPU ${index} temp`,
        bind: { value: key },
        config: { unit: '°C' },
      });
    }
  }

  add('audio.volume', 'Volume', { kind: 'slider', title: 'Volume', bind: { value: 'audio.volume', set: 'audio.setVolume' } });
  add('audio.muted', 'Mute', {
    kind: 'toggle',
    title: 'Sound',
    bind: { value: 'audio.muted', set: 'audio.setMute' },
    config: { onLabel: 'Muted', offLabel: 'On' },
  });
  add('audio.device', 'Audio output', {
    kind: 'select',
    title: 'Output',
    bind: { options: 'audio.devices', value: 'audio.device', set: 'audio.setDefaultDevice' },
  });

  // The rest as plain values; lists have no widget of their own yet.
  for (const key of catalog.keys) {
    if (used.has(key.key) || key.type === 'list') continue;
    const percent = key.type === 'number' && key.unit === '%';
    add(key.key, key.key, { kind: percent ? 'gauge' : 'value', bind: { value: key.key } });
  }

  return presets;
}

/** "NVIDIA GeForce RTX 4060" → "RTX 4060": the part that tells cards apart. */
export function shortCardName(name: string): string {
  return name.replace(/^(NVIDIA|AMD|Intel(\(R\))?)\s+/i, '').replace(/^(GeForce|Radeon|Arc)\s+/i, '').trim() || name;
}
