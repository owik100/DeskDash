import type { JsonValue } from '../protocol/types';

/**
 * The made-up apps of the demo's PC, as the server's apps.list. They have no icons: the demo fetches nothing, and those of
 * real programs are not ours to show, so the widget draws its letters.
 */
export const DEMO_APPS = [
  { id: 'demo-1', name: 'Browser', kind: 'app' },
  { id: 'demo-2', name: 'Music', kind: 'app' },
  { id: 'demo-3', name: 'Code editor', kind: 'app' },
  { id: 'demo-4', name: 'Notes', kind: 'app' },
  { id: 'demo-5', name: 'Files', kind: 'app' },
  { id: 'demo-6', name: 'Calculator', kind: 'app' },
  { id: 'demo-7', name: 'Photos', kind: 'app' },
  { id: 'demo-8', name: 'example.com', kind: 'web' },
] as const;

/** Those that run when the demo starts. */
export const DEMO_RUNNING: readonly string[] = ['demo-1', 'demo-2'];

/** apps.list with these running; undefined for any other key. */
export function demoApps(key: string, running: ReadonlySet<string> = new Set(DEMO_RUNNING)): JsonValue | undefined {
  if (key !== 'apps.list') return undefined;
  return DEMO_APPS.map(app => ({ ...app, icon: null, running: app.kind === 'app' && running.has(app.id) }));
}
