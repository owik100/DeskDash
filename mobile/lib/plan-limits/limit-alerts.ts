/**
 * The messages about a limit of an AI plan that has reached the widget's warning or critical level: once for each level,
 * until the limit starts again. What was said is kept on the device, so opening the app again does not say it twice. No
 * React here, and the storage is passed in: tested in limit-alerts.test.ts. Shown by components/timer-alerts.tsx, fed by
 * widgets/limit-watch.tsx.
 */
import type { Dashboard, DashboardWidget } from '../protocol/types.ts';
import { optionBoolean, optionString } from '../protocol/widget-kinds.ts';
import type { TextStorage } from '../saved-dashboard.ts';
import { durationText, widgetRef } from '../widget-logic.ts';
import { limitLevel, limitTexts, type PlanLimits } from './limits.ts';
import { PlanServices, isPlanLimitsKey, planServiceOf, type PlanService } from './services.ts';

const STORAGE_KEY = 'deskdash.limitsSaid';
/** One sound twice (widgets/ringer.ts), as for a reminder. */
const NUDGE_MS = 4000;

type Level = NonNullable<ReturnType<typeof limitLevel>>;

export interface LimitAlert {
  service: PlanService;
  /** The widget it comes from, "dashboardId/widgetId". */
  ref: string;
  /** "5h". */
  name: string;
  level: Level;
  used: number;
  /** In Unix seconds; null when not known. */
  resetsAt: number | null;
  /** Rings until then; undefined: silent. */
  ringUntil: number | undefined;
}

/** What was said about a limit, and when it starts again: after that it may be said again. */
interface Said {
  level: Level;
  resetsAt: number | null;
}

export type LimitAlerts = ReadonlyMap<string, LimitAlert>;

/** The widgets that tell, on any page: the first one of each plan, so two of them do not say the same twice. */
export function tellingWidgets(dashboard: Pick<Dashboard, 'pages'>): DashboardWidget[] {
  const byKey = new Map<string, DashboardWidget>();
  for (const widget of dashboard.pages.flatMap(page => page.widgets)) {
    const key = widget.bind.value;
    if (key && isPlanLimitsKey(key) && (optionString(widget, 'alert') ?? 'none') !== 'none' && !byKey.has(key)) byKey.set(key, widget);
  }
  return [...byKey.values()];
}

/** The two lines of the message. */
export function limitAlertText(alert: LimitAlert, now: number): { title: string; detail: string } {
  const seconds = alert.resetsAt === null ? 0 : alert.resetsAt - now / 1000;
  const used = alert.used >= 100 ? 'Used up' : `${alert.used}% used`;
  return {
    title: `${PlanServices[alert.service].name} · ${alert.name} limit`,
    detail: seconds > 0 ? `${used}, starts again in ${durationText(Math.ceil(seconds / 60) * 60)}` : used,
  };
}

export interface LimitAlertStore {
  /** Those on screen. The same object until something changes. */
  alerts(): LimitAlerts;
  subscribe(listener: () => void): () => void;
  /** A new reading for this widget. */
  check(dashboardId: string, widget: DashboardWidget, limits: PlanLimits, now: number): Promise<void>;
  dismiss(key: string): void;
}

export function createLimitAlerts(storage: TextStorage): LimitAlertStore {
  let alerts: LimitAlerts = new Map();
  let said = new Map<string, Said>();
  let writing = Promise.resolve();
  const listeners = new Set<() => void>();
  const show = (next: LimitAlerts) => {
    alerts = next;
    listeners.forEach(listener => listener());
  };

  const ready = storage
    .getItem(STORAGE_KEY)
    .then(text => {
      const saved = JSON.parse(text ?? '{}') as unknown;
      if (typeof saved === 'object' && saved !== null) said = new Map(Object.entries(saved).filter((item): item is [string, Said] => isSaid(item[1])));
    })
    .catch(error => console.warn('Could not read what was said about the limits:', error));

  return {
    alerts: () => alerts,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async check(dashboardId, widget, limits, now) {
      await ready;
      const service = planServiceOf(widget.bind.value);
      if (!service || limits.problem) return;
      const next = new Map(alerts);
      let changed = false;
      let toSave = false;
      const texts = limitTexts(limits, now);
      limits.windows.forEach((window, i) => {
        const { name, used } = texts[i];
        const key = `limit/${service}/${name}`;
        let before = said.get(key);
        // It has started again since.
        if (before && before.resetsAt !== null && before.resetsAt <= now / 1000) before = undefined;
        // Not known now (it has just started again): the next reading says.
        const reached = used === null ? undefined : limitLevel(widget, used);
        const level = reached === 'warning' && optionString(widget, 'alert') !== 'warning' ? undefined : reached;
        if (level !== undefined && used !== null) {
          const isNew = !before || (before.level === 'warning' && level === 'critical');
          const shown = next.get(key);
          if (isNew || (shown && (shown.used !== used || shown.level !== level || shown.resetsAt !== window.resetsAt))) {
            const ringUntil = !isNew ? shown?.ringUntil : optionBoolean(widget, 'alertSound') !== false ? now + NUDGE_MS : undefined;
            next.set(key, { service, ref: widgetRef(dashboardId, widget.id), name, level, used, resetsAt: window.resetsAt, ringUntil });
            changed = true;
          }
          const kept = said.get(key);
          if (kept?.level !== level || kept.resetsAt !== window.resetsAt) {
            said.set(key, { level, resetsAt: window.resetsAt });
            toSave = true;
          }
        } else if (used !== null || !before) {
          if (said.delete(key)) toSave = true;
          if (next.delete(key)) changed = true;
        }
      });
      if (changed) show(next);
      if (!toSave) return;
      const text = JSON.stringify(Object.fromEntries(said));
      writing = writing.then(() => storage.setItem(STORAGE_KEY, text)).catch(error => console.warn('Could not save what was said about the limits:', error));
      await writing;
    },
    dismiss(key) {
      if (!alerts.has(key)) return;
      const next = new Map(alerts);
      next.delete(key);
      show(next);
    },
  };
}

function isSaid(value: unknown): value is Said {
  if (typeof value !== 'object' || value === null) return false;
  const { level, resetsAt } = value as Record<string, unknown>;
  return (level === 'warning' || level === 'critical') && (resetsAt === null || Number.isFinite(resetsAt));
}
