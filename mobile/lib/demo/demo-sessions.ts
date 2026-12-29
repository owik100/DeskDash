import type { JsonValue } from '../protocol/types';

const ROUND = 60;

/** ai.sessions of the demo: one goes through its states by the clock, the others keep to theirs. */
export function demoSessions(second: number): JsonValue {
  const t = Math.floor(second);
  const passed = t % ROUND;
  const [state, from] = passed < 30 ? ['working', 0] : passed < 45 ? ['waiting', 30] : ['idle', 45];
  const half = t - (t % 1800);
  const sessions = [
    { id: 'demo1', app: 'claude', name: 'Add a login page', folder: 'webshop', state, need: state === 'waiting' ? 'permission' : null, since: t - passed + Number(from) },
    { id: 'demo2', app: 'codex', name: 'Fix the failing tests', folder: 'api', state: 'working', need: null, since: half - 240 },
    { id: 'demo3', app: 'opencode', name: 'Write the release notes', folder: 'webshop', state: 'idle', need: null, since: half - 1500 },
  ];
  const rank = (s: string) => ['waiting', 'working', 'idle'].indexOf(s);
  return { sessions: sessions.sort((a, b) => rank(a.state) - rank(b.state) || b.since - a.since), problem: null };
}
