import type { DashboardWidget, JsonValue } from '../protocol/types';
import { optionNumber } from '../protocol/widget-kinds.ts';
import { durationText } from '../widget-logic.ts';
import { PlanServices, type PlanService } from './services.ts';

/** How much of the limits of the user's plan is used (DeskDash.Core PlanLimits), the value of claude.limits, codex.limits and opencode.limits. */
export interface PlanLimits {
  /** The limits the plan has, the shortest first: up to three (OpenCode Go), one (a verified Ultra account, a free Codex) or none. */
  windows: LimitWindow[];
  /** Why there are none: what the user has to set up on the PC, or no answer yet. */
  problem: Problem | null;
}

export interface LimitWindow {
  /** How long it runs before it starts again: 300 for 5 hours; null when the service does not say. */
  minutes: number | null;
  /** Percent used, 0–100; null when not known now. */
  used: number | null;
  /** When it starts again, in Unix seconds; null when it has not started. */
  resetsAt: number | null;
}

const PROBLEMS = {
  notInstalled: (program: string) => `Needs ${program} on the PC`,
  noPlan: (program: string) => `Sign in to ${program} on the PC`,
  outdated: (program: string) => `Update ${program} on the PC`,
  noAnswer: (program: string) => `No answer from ${program}`,
} as const;
type Problem = keyof typeof PROBLEMS;

/** The most limits a plan has. */
const MOST_LIMITS = 3;

const isObject = (value: JsonValue | undefined): value is Record<string, JsonValue> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value: JsonValue | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The limits from a data value; null before the first reading or when the value is not one. */
export function readPlanLimits(value: JsonValue | undefined): PlanLimits | null {
  if (!isObject(value)) return null;
  const problem = (Object.keys(PROBLEMS) as Problem[]).find(name => name === value.problem) ?? null;
  const windows = Array.isArray(value.windows) ? value.windows.filter(isObject).slice(0, MOST_LIMITS) : [];
  return {
    windows: windows.map(window => {
      const [minutes, used] = [number(window.minutes), number(window.used)];
      return {
        minutes: minutes !== null && minutes > 0 ? minutes : null,
        used: used === null ? null : Math.min(100, Math.max(0, Math.round(used))),
        resetsAt: number(window.resetsAt),
      };
    }),
    problem,
  };
}

/** One limit as the widget shows it. */
export interface LimitText {
  /** How long it runs: "5h", "30d"; "limit" when the service does not say. */
  name: string;
  /** Percent used; null: not known (before a reading, and from a reset until the next one). */
  used: number | null;
  /** "8%" or "—". */
  percent: string;
  /** The time until it starts again, "2h 10m"; undefined when not known. */
  left: string | undefined;
  /** For screen readers. */
  spoken: string;
}

/** The name of a limit, short and spoken; a service may count a minute more or less. */
function nameOf(minutes: number | null): [string, string] {
  if (minutes === null) return ['limit', 'Usage'];
  if (minutes < 59) return [`${Math.round(minutes)}m`, `${Math.round(minutes)}-minute`];
  const hours = Math.round(minutes / 60);
  if (hours < 24) return [`${hours}h`, `${hours}-hour`];
  const days = Math.round(hours / 24);
  return [`${days}d`, `${days}-day`];
}

/** The limits the plan has, at `now` (ms). */
export function limitTexts(limits: PlanLimits, now: number): LimitText[] {
  return limits.windows.map(window => {
    const [name, long] = nameOf(window.minutes);
    const seconds = window.resetsAt === null ? null : window.resetsAt - now / 1000;
    if (window.used === null || (seconds !== null && seconds <= 0)) {
      return { name, used: null, percent: '—', left: undefined, spoken: `${long} limit: not known` };
    }
    // The minute that has begun counts: "0 min" would say it has started again.
    const left = seconds === null ? undefined : durationText(Math.ceil(seconds / 60) * 60);
    const percent = `${window.used}%`;
    return { name, used: window.used, percent, left, spoken: `${long} limit: ${percent} used${left ? `, starts again in ${left}` : ''}` };
  });
}

/** Before the first reading: the limits the plan is likely to have, empty, where the real ones will be. */
export function awaitedLimits(service: PlanService): LimitText[] {
  const { name: of, limits } = PlanServices[service];
  return limits.map(name => ({ name, used: null, percent: '…', left: undefined, spoken: `Getting the ${of} limits` }));
}

/** The limits for a card with room for `count`: the most used ones, in their own order. */
export function fullest<T extends Pick<LimitText, 'used'>>(limits: readonly T[], count: number): T[] {
  const byUse = [...limits].sort((a, b) => (b.used ?? -1) - (a.used ?? -1)).slice(0, count);
  return limits.filter(limit => byUse.includes(limit));
}

/** Shown when the plan has no limit (paid by usage). */
export const NO_LIMITS = 'This plan has no limits to show';

/** Shown in place of the limits. */
export function problemText(problem: Problem, service: PlanService): string {
  return PROBLEMS[problem](PlanServices[service].program);
}

/** The level of a limit by the widget's own options, "Warning from" and "Critical from". */
export function limitLevel(widget: DashboardWidget, used: number | null): 'warning' | 'critical' | undefined {
  if (used === null) return undefined;
  if (used >= (optionNumber(widget, 'criticalAt') ?? 100)) return 'critical';
  return used >= (optionNumber(widget, 'warningAt') ?? 100) ? 'warning' : undefined;
}
