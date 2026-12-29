import type { JsonValue } from '../protocol/types';

/** The made-up OBS of the demo: it records from the start, and "started" things only count the time. */
export interface DemoObs {
  /** The Unix seconds they run from; null: they don't. */
  recordingFrom: number | null;
  streamingFrom: number | null;
  scene: string;
}

export const DEMO_SCENES = ['Starting soon', 'Game', 'Camera', 'Screen', 'Be right back', 'The end'] as const;

export function initialObs(second: number): DemoObs {
  return { recordingFrom: second - 754, streamingFrom: null, scene: 'Game' };
}

/** obs.now, as the server's; undefined for any other key. */
export function demoObs(key: string, second: number, obs: DemoObs = initialObs(second)): JsonValue | undefined {
  if (key !== 'obs.now') return undefined;
  const seconds = (from: number | null) => (from === null ? 0 : Math.max(0, second - from));
  return {
    state: 'ready',
    stream: { active: obs.streamingFrom !== null, reconnecting: false, seconds: seconds(obs.streamingFrom) },
    record: { active: obs.recordingFrom !== null, paused: false, seconds: seconds(obs.recordingFrom) },
    scene: obs.scene,
    scenes: [...DEMO_SCENES],
  };
}

/** The OBS after an action of the server's; null: it takes no such value. Undefined for the actions of others. */
export function actOnObs(obs: DemoObs, id: string, value: JsonValue | undefined, second: number): DemoObs | null | undefined {
  switch (id) {
    case 'obs.setRecord':
      return typeof value === 'boolean' ? { ...obs, recordingFrom: value ? (obs.recordingFrom ?? second) : null } : null;
    case 'obs.setStream':
      return typeof value === 'boolean' ? { ...obs, streamingFrom: value ? (obs.streamingFrom ?? second) : null } : null;
    case 'obs.setScene':
      return DEMO_SCENES.some(name => name === value) ? { ...obs, scene: value as string } : null;
    default:
      return undefined;
  }
}
