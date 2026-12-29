import type { JsonValue } from '../protocol/types';

/** The made-up OBS of the demo: it records from the start, and "started" things only count the time. */
export interface DemoObs {
  /** The Unix seconds they run from; null: they don't. */
  recordingFrom: number | null;
  streamingFrom: number | null;
  /** The recording waits since then. */
  pausedAt: number | null;
  scene: string;
  muted: string[];
}

export const DEMO_SCENES = ['Starting soon', 'Game', 'Camera', 'Screen', 'Be right back', 'The end'] as const;

const SOUNDS = [
  { name: 'Mic/Aux', mic: true },
  { name: 'Desktop Audio', mic: false },
  { name: 'Music', mic: false },
];

export function initialObs(second: number): DemoObs {
  return { recordingFrom: second - 754, streamingFrom: null, pausedAt: null, scene: 'Game', muted: ['Music'] };
}

/** obs.now, as the server's; undefined for any other key. */
export function demoObs(key: string, second: number, obs: DemoObs = initialObs(second)): JsonValue | undefined {
  if (key !== 'obs.now') return undefined;
  const seconds = (from: number | null, now = second) => (from === null ? 0 : Math.max(0, now - from));
  return {
    state: 'ready',
    stream: { active: obs.streamingFrom !== null, reconnecting: false, seconds: seconds(obs.streamingFrom) },
    record: { active: obs.recordingFrom !== null, paused: obs.pausedAt !== null, seconds: seconds(obs.recordingFrom, obs.pausedAt ?? second) },
    scene: obs.scene,
    scenes: [...DEMO_SCENES],
    sounds: SOUNDS.map(sound => ({ ...sound, muted: obs.muted.includes(sound.name) })),
  };
}

/** The OBS after an action of the server's; null: it takes no such value. Undefined for the actions of others. */
export function actOnObs(obs: DemoObs, id: string, value: JsonValue | undefined, second: number): DemoObs | null | undefined {
  switch (id) {
    case 'obs.setRecord':
      return typeof value === 'boolean' ? { ...obs, recordingFrom: value ? (obs.recordingFrom ?? second) : null, pausedAt: value ? obs.pausedAt : null } : null;
    case 'obs.setPause':
      if (typeof value !== 'boolean' || obs.recordingFrom === null) return null;
      if (value) return { ...obs, pausedAt: obs.pausedAt ?? second };
      return { ...obs, recordingFrom: obs.recordingFrom + (obs.pausedAt === null ? 0 : second - obs.pausedAt), pausedAt: null };
    case 'obs.setMute': {
      if (value === null || typeof value !== 'object' || Array.isArray(value) || typeof value.muted !== 'boolean') return null;
      const name = SOUNDS.find(sound => sound.name === value.name)?.name;
      if (name === undefined) return null;
      return { ...obs, muted: [...obs.muted.filter(other => other !== name), ...(value.muted ? [name] : [])] };
    }
    case 'obs.setStream':
      return typeof value === 'boolean' ? { ...obs, streamingFrom: value ? (obs.streamingFrom ?? second) : null } : null;
    case 'obs.setScene':
      return DEMO_SCENES.some(name => name === value) ? { ...obs, scene: value as string } : null;
    default:
      return undefined;
  }
}
