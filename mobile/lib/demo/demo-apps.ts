import type { JsonValue } from '../protocol/types';
import { demoAppIcon } from './demo-app-pictures.ts';

/**
 * The made-up apps of the demo's PC, as the server's apps.list, with pictures drawn for them (demo-app-pictures.ts): the
 * demo fetches nothing, and the icons of real programs are not ours to show.
 */
export const DEMO_APPS = [
  { id: 'demo-1', name: 'Browser', kind: 'app', picture: 'browser' },
  { id: 'demo-2', name: 'Music', kind: 'app', picture: 'music' },
  { id: 'demo-3', name: 'Code editor', kind: 'app', picture: 'code' },
  { id: 'demo-4', name: 'Notes', kind: 'app', picture: 'notes' },
  { id: 'demo-5', name: 'Files', kind: 'app', picture: 'files' },
  { id: 'demo-6', name: 'Calculator', kind: 'app', picture: 'calculator' },
  { id: 'demo-7', name: 'Photos', kind: 'app', picture: 'photos' },
  { id: 'demo-8', name: 'example.com', kind: 'web', picture: 'page' },
] as const;

/** Those that run when the demo starts. */
export const DEMO_RUNNING: readonly string[] = ['demo-1', 'demo-2'];

/** apps.list with these running; undefined for any other key. */
export function demoApps(key: string, running: ReadonlySet<string> = new Set(DEMO_RUNNING)): JsonValue | undefined {
  if (key !== 'apps.list') return undefined;
  return DEMO_APPS.map(({ id, name, kind, picture }) => ({ id, name, kind, icon: demoAppIcon(picture), running: kind === 'app' && running.has(id) }));
}
