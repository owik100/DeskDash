import type { DashboardWidget, JsonValue } from '../protocol/types';
import { optionNumber } from '../protocol/widget-kinds.ts';
import { durationText } from '../widget-logic.ts';

/** How much of the limits of the user's Claude plan is used (DeskDash.Core ClaudeLimits). */
export const CLAUDE_KEY = 'claude.limits';

export interface ClaudeWindow {
  /** Percent used, 0–100; null when not known now. */
  used: number | null;
  /** When it starts again, in Unix seconds; null when it has not started. */
  resetsAt: number | null;
}

const PROBLEMS = {
  notInstalled: 'Needs Claude Code on the PC',
  noPlan: 'Sign in to Claude Code on the PC',
  noAnswer: 'No answer from Claude Code',
} as const;
type Problem = keyof typeof PROBLEMS;

/** null: the plan has no such limit (a verified Ultra account has no 5-hour one). */
export interface ClaudeLimits {
  fiveHour: ClaudeWindow | null;
  sevenDay: ClaudeWindow | null;
  /** Why there are none: what the user has to set up on the PC, or no answer yet. */
  problem: Problem | null;
}

const isObject = (value: JsonValue | undefined): value is Record<string, JsonValue> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value: JsonValue | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function readWindow(value: JsonValue | undefined): ClaudeWindow | null {
  if (!isObject(value)) return null;
  const used = number(value.used);
  return { used: used === null ? null : Math.min(100, Math.max(0, Math.round(used))), resetsAt: number(value.resetsAt) };
}

/** claude.limits from a data value; null before the first reading or when the value is not one. */
export function readClaudeLimits(value: JsonValue | undefined): ClaudeLimits | null {
  if (!isObject(value)) return null;
  const problem = (Object.keys(PROBLEMS) as Problem[]).find(name => name === value.problem) ?? null;
  return { fiveHour: readWindow(value.fiveHour), sevenDay: readWindow(value.sevenDay), problem };
}

/** One limit as the widget shows it. */
export interface LimitText {
  name: '5h' | '7d';
  /** Percent used; null: not known (before a reading, and from a reset until the next one). */
  used: number | null;
  /** "8%" or "—". */
  percent: string;
  /** The time until it starts again, "2h 10m"; undefined when not known. */
  left: string | undefined;
  /** For screen readers. */
  spoken: string;
}

/** The limits the plan has, at `now` (ms): two, one or none. */
export function limitTexts(limits: ClaudeLimits, now: number): LimitText[] {
  const text = (name: LimitText['name'], long: string, window: ClaudeWindow | null): LimitText[] => {
    if (!window) return [];
    const seconds = window.resetsAt === null ? null : window.resetsAt - now / 1000;
    if (window.used === null || (seconds !== null && seconds <= 0)) {
      return [{ name, used: null, percent: '—', left: undefined, spoken: `${long} limit: not known` }];
    }
    // The minute that has begun counts: "0 min" would say it has started again.
    const left = seconds === null ? undefined : durationText(Math.ceil(seconds / 60) * 60);
    const percent = `${window.used}%`;
    return [{ name, used: window.used, percent, left, spoken: `${long} limit: ${percent} used${left ? `, starts again in ${left}` : ''}` }];
  };
  return [...text('5h', '5-hour', limits.fiveHour), ...text('7d', '7-day', limits.sevenDay)];
}

/** Shown when the plan has neither limit (Enterprise paid by usage). */
export const NO_LIMITS = 'No 5-hour or 7-day limit on this plan';

/** Shown in place of the limits. */
export function problemText(problem: Problem): string {
  return PROBLEMS[problem];
}

/** The level of a limit by the widget's own options, "Warning from" and "Critical from". */
export function limitLevel(widget: DashboardWidget, used: number | null): 'warning' | 'critical' | undefined {
  if (used === null) return undefined;
  if (used >= (optionNumber(widget, 'criticalAt') ?? 100)) return 'critical';
  return used >= (optionNumber(widget, 'warningAt') ?? 100) ? 'warning' : undefined;
}
