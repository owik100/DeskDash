/**
 * The messages about AI sessions on the PC that wait for the user or are done, unless the widget has them off. Each is said once,
 * when it happens: what was so already at the first look is only on the widget. No React here: tested in
 * session-alerts.test.ts. Shown by components/timer-alerts.tsx, fed by widgets/session-watch.tsx.
 */
import type { Dashboard, DashboardWidget } from '../protocol/types.ts';
import { optionBoolean, optionString } from '../protocol/widget-kinds.ts';
import { widgetRef } from '../widget-logic.ts';
import { SESSIONS_KEY, appName, sessionName, type AiSession, type SessionState } from './sessions.ts';

/** One sound twice (widgets/ringer.ts), as for a reminder. */
const NUDGE_MS = 4000;
/** "Done" goes by itself; one that waits stays until it does not. */
const DONE_MS = 60_000;
/** Done longer ago than this, seen only now (the app was closed): no news any more. */
const LATE_MS = 10 * 60_000;

export interface SessionAlert {
  /** The widget it comes from, "dashboardId/widgetId". */
  ref: string;
  state: 'waiting' | 'done';
  title: string;
  detail: string;
  /** Gone from then on; undefined: stays. */
  until: number | undefined;
  /** Rings until then; undefined: silent. */
  ringUntil: number | undefined;
}

export type SessionAlerts = ReadonlyMap<string, SessionAlert>;

/** What a widget tells; when nothing is set, both, as the editor shows (protocol/widget-kinds.ts). */
const tells = (widget: DashboardWidget) => optionString(widget, 'alert') ?? 'done';

/** The widget that tells, on any page: the first one not turned off, as two would say the same twice. */
export function tellingWidget(dashboard: Pick<Dashboard, 'pages'>): DashboardWidget | undefined {
  return dashboard.pages.flatMap(page => page.widgets).find(widget => widget.bind.value === SESSIONS_KEY && tells(widget) !== 'none');
}

export interface SessionAlertStore {
  /** Those on screen. The same object until something changes. */
  alerts(): SessionAlerts;
  subscribe(listener: () => void): () => void;
  /** The sessions now, as the widget that tells sees them. */
  check(dashboardId: string, widget: DashboardWidget, sessions: readonly AiSession[], now: number): void;
  /** The sessions whose questions this device shows with their answers: nothing more is said about that wait of theirs. */
  asked(sessions: ReadonlySet<string>): void;
  dismiss(key: string): void;
  /** Nobody watches any more. */
  clear(): void;
}

export function createSessionAlerts(): SessionAlertStore {
  let alerts: SessionAlerts = new Map();
  let before: ReadonlyMap<string, SessionState> | undefined;
  let asking: ReadonlySet<string> = new Set();
  /** Also those answered a moment ago: the PC says a little later that they do not wait any more. */
  const askedOf = new Set<string>();
  const listeners = new Set<() => void>();
  const show = (next: SessionAlerts) => {
    alerts = next;
    listeners.forEach(listener => listener());
  };

  return {
    alerts: () => alerts,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check(dashboardId, widget, sessions, now) {
      const known = before;
      before = new Map(sessions.map(session => [session.id, session.state]));
      const next = new Map(alerts);
      for (const [key, alert] of alerts) {
        const state = before.get(key);
        const holds = alert.state === 'waiting' ? state === 'waiting' : state === 'idle' && (alert.until ?? now) > now;
        if (!holds) next.delete(key);
      }
      for (const session of known ? sessions : []) {
        const was = known!.get(session.id);
        const waits = session.state === 'waiting' && was !== 'waiting' && !askedOf.has(session.id);
        const done = session.state === 'idle' && was === 'working' && tells(widget) === 'done' && (session.since === null || now - session.since < LATE_MS);
        if (!waits && !done) continue;
        const app = appName(session);
        next.set(session.id, {
          ref: widgetRef(dashboardId, widget.id),
          state: waits ? 'waiting' : 'done',
          title: sessionName(session, optionString(widget, 'label') === 'folder'),
          detail: done ? `${app} is done` : session.need === 'permission' ? `${app} needs your permission` : session.need === 'answer' ? `${app} has a question` : `${app} is waiting for you`,
          until: done ? now + DONE_MS : undefined,
          ringUntil: optionBoolean(widget, 'alertSound') !== false ? now + NUDGE_MS : undefined,
        });
      }
      for (const id of askedOf) if (!asking.has(id) && before.get(id) !== 'waiting') askedOf.delete(id);
      if (next.size !== alerts.size || [...next].some(([key, alert]) => alerts.get(key) !== alert)) show(next);
    },
    asked(sessions) {
      asking = new Set(sessions);
      sessions.forEach(id => askedOf.add(id));
      const next = new Map([...alerts].filter(([key, { state }]) => state !== 'waiting' || !asking.has(key)));
      if (next.size !== alerts.size) show(next);
    },
    dismiss(key) {
      if (!alerts.has(key)) return;
      const next = new Map(alerts);
      next.delete(key);
      show(next);
    },
    clear() {
      before = undefined;
      askedOf.clear();
      if (alerts.size > 0) show(new Map());
    },
  };
}
