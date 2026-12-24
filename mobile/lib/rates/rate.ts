/**
 * The rate of a currency or a coin as the server sends it (DeskDash.Core RateReport), checked, and its texts. No React
 * here: tested under Node (rate.test.ts).
 */
import type { JsonValue } from '../protocol/types';

export interface RateReport {
  /** When it was fetched, in ms. */
  at: number;
  /** "EUR", "BTC", and what it is called. */
  base: string;
  name: string;
  /** The currency the rate is in. */
  quote: string;
  rate: number;
  /** In percent: since the previous working day for a currency, over 24 hours for a coin; null: not known. */
  change: number | null;
  /** In percent, over the 7 days of a coin's history, which has the shape of its price in dollars; null: not known, or a currency. */
  weekChange: number | null;
  /** The day a currency's rate is of, "2026-12-23"; null for a coin, whose price is of now. */
  date: string | null;
  /** At even steps, the oldest first; empty: not known. */
  history: number[];
  /** How many days the history covers. */
  days: number;
}

const finite = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const text = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '');

/** The report from a data value; null when there is none or the value is not one. */
export function readRate(value: JsonValue | undefined): RateReport | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const report = value as Record<string, JsonValue>;
  if (!finite(report.at) || !finite(report.rate) || !text(report.base) || !text(report.quote)) return null;
  return {
    at: report.at * 1000,
    base: text(report.base),
    name: text(report.name),
    quote: text(report.quote),
    rate: report.rate,
    change: finite(report.change) ? report.change : null,
    weekChange: finite(report.weekChange) ? report.weekChange : null,
    date: /^\d{4}-\d\d-\d\d$/.test(text(report.date)) ? text(report.date) : null,
    history: Array.isArray(report.history) ? report.history.filter(finite) : [],
    days: finite(report.days) ? report.days : 0,
  };
}

export const pairText = (report: RateReport) => `${report.base}/${report.quote}`;

/**
 * An amount with as many digits as are worth reading: "201,225" for a bitcoin, "4.4325" for a euro, "84.21" for a coin
 * of some worth, "0.00001335" for one of almost none.
 */
export function amountText(value: number, isCoin: boolean): string {
  const size = Math.abs(value);
  if (size > 0 && size < 1) return value.toFixed(Math.min(12, 3 - Math.floor(Math.log10(size))));
  const [whole, part] = value.toFixed(size >= 10000 ? 0 : size >= (isCoin ? 10 : 100) ? 2 : 4).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return part === undefined ? grouped : `${grouped}.${part}`;
}

export type Direction = 'up' | 'down' | 'same';

/** "▲ 2.64%"; the arrow says what the color does. Undefined when the change is not known. */
export function changeText(percent: number | null): { text: string; direction: Direction; spoken: string } | undefined {
  if (percent === null) return undefined;
  const size = Math.abs(percent).toFixed(2);
  const direction: Direction = Number(size) === 0 ? 'same' : percent > 0 ? 'up' : 'down';
  return {
    text: direction === 'same' ? `${size}%` : `${direction === 'up' ? '▲' : '▼'} ${size}%`,
    direction,
    spoken: direction === 'same' ? 'no change' : `${direction} ${size}%`,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/**
 * What the rate is of and from when, the longest first, for the width there is: "Euro · 23 Dec", "23 Dec". A coin says
 * when only once its price is old: "Bitcoin · as of 14:15".
 */
export function noteTexts(report: RateReport, old: boolean): string[] {
  const at = new Date(report.at);
  const when = report.date
    ? `${Number(report.date.slice(8))} ${MONTHS[Number(report.date.slice(5, 7)) - 1] ?? ''}`.trim()
    : old
      ? `as of ${two(at.getHours())}:${two(at.getMinutes())}`
      : '';
  return [[report.name, when].filter(Boolean).join(' · '), when || report.name].filter(Boolean);
}

/** The lowest and the highest rate of what the chart shows: "4.4228 – 4.4838"; undefined without one. */
export function spreadText(history: readonly number[], isCoin: boolean): string | undefined {
  if (history.length < 2) return undefined;
  return `${amountText(Math.min(...history), isCoin)} – ${amountText(Math.max(...history), isCoin)}`;
}

/** The range of the chart, with a little room; a history that never moved is a line in the middle. */
export function chartRange(history: readonly number[]): { min: number; max: number } {
  const [low, high] = [Math.min(...history), Math.max(...history)];
  const room = high > low ? (high - low) * 0.08 : Math.abs(high) * 0.01 || 1;
  return { min: low - room, max: high + room };
}
