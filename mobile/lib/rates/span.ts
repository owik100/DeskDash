/**
 * The pair a rate's key stands for, and how many days of it the chart shows. No React here: tested under Node
 * (span.test.ts); the editor uses it too.
 */
import type { DashboardWidget, JsonValue } from '../protocol/types';

export interface RatePair {
  /** A cryptocurrency, else a currency. */
  coin: boolean;
  /** The code of the currency or the id of the coin, in small letters as in the key. */
  base: string;
  quote: string;
}

/** The pair of "currency.eur_pln.rate" or "crypto.bitcoin_pln.rate"; undefined for any other key. */
export function ratePairOf(key: string | undefined): RatePair | undefined {
  const [, area, base, quote] = /^(currency|crypto)\.([a-z0-9-]+)_([a-z]{3})\.rate$/.exec(key ?? '') ?? [];
  return area ? { coin: area === 'crypto', base, quote } : undefined;
}

export const rateKeyOf = ({ coin, base, quote }: RatePair) => `${coin ? 'crypto' : 'currency'}.${base}_${quote}.rate`;

/** The days of each choice of the "span" option (lib/protocol/widget-kinds.ts). */
const SPANS: Record<string, number> = { '1d': 1, '7d': 7, '30d': 30, '90d': 90, '1y': 365 };

/** The choice that "auto" stands for: a currency has one rate a day, a coin moves by the hour. */
export const usualSpan = (coin: boolean) => (coin ? '7d' : '30d');

/** How many days the widget's chart shows. A currency has no hours to show a day of: a week is its shortest. */
export function spanDays(widget: Pick<DashboardWidget, 'bind' | 'config'>): number {
  const coin = ratePairOf(widget.bind.value)?.coin ?? false;
  const chosen = widget.config?.span;
  const span = typeof chosen === 'string' && Object.hasOwn(SPANS, chosen) ? chosen : usualSpan(coin);
  return !coin && span === '1d' ? 7 : SPANS[span];
}

/** Days that come with the price of a coin; more of them are under a key of their own. */
const COIN_DAYS = 7;

/** The key of a coin's last year, when the widget's chart needs it; undefined: the rate has all it shows. */
export function yearKeyOf(widget: Pick<DashboardWidget, 'kind' | 'bind' | 'config'>): string | undefined {
  const pair = ratePairOf(widget.bind.value);
  if (widget.kind !== 'rate' || !pair?.coin || widget.config?.chart === false || spanDays(widget) <= COIN_DAYS) return undefined;
  return `crypto.${pair.base}_${pair.quote}.year`;
}

export interface History {
  /** Rates at even steps, the oldest first. */
  rates: number[];
  /** How many days they cover. */
  days: number;
}

/** The last year from a data value; undefined while there is none. */
export function readYear(value: JsonValue | undefined): History | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { history, days } = value as Record<string, JsonValue>;
  const rates = Array.isArray(history) ? history.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : [];
  return rates.length > 1 && typeof days === 'number' && days > 0 ? { rates, days } : undefined;
}

/** The last days of a history; all of it when it is no longer than that. */
export function lastDays({ rates, days }: History, wanted: number): History {
  if (days <= wanted || rates.length < 2) return { rates, days };
  const steps = Math.max(1, Math.round(((rates.length - 1) * wanted) / days));
  return { rates: rates.slice(-steps - 1), days: wanted };
}

/**
 * What the chart shows: the days chosen, of the year when it is there, else of what came with the rate (while the year
 * is on its way: the caption says how long it is). It always ends at the rate now.
 */
export function chartHistory(report: { history: number[]; days: number; rate: number }, year: History | undefined, wanted: number): History {
  const own = { rates: report.history, days: report.days };
  const from = year && wanted > own.days ? { ...year, rates: [...year.rates.slice(0, -1), report.rate] } : own;
  return lastDays(from, wanted);
}

/** "24 hours", "30 days", "1 year"; undefined when not known. */
export function spanText(days: number): string | undefined {
  return days <= 0 ? undefined : days === 1 ? '24 hours' : days === 365 ? '1 year' : `${days} days`;
}

/**
 * The change to show and the days it is over: those of the chart, so that both tell the same; the last day when the
 * widget asks for it, has no chart or knows no history.
 */
export function changeOver(
  widget: Pick<DashboardWidget, 'config'>,
  report: { change: number | null; weekChange: number | null },
  { rates, days }: History,
): { percent: number | null; days: number } {
  const lastDay = { percent: report.change, days: 1 };
  if (widget.config?.chart === false || widget.config?.changeOver === 'day' || days <= 1 || rates.length < 2 || rates[0] <= 0) return lastDay;
  if (days === COIN_DAYS && report.weekChange !== null) return { percent: report.weekChange, days };
  return { percent: (rates[rates.length - 1] / rates[0] - 1) * 100, days };
}

/** "24h", "1d" for a currency, "30d", "1y": the days of a change, beside it. */
export const periodText = (days: number, isCoin: boolean) => (days === 1 && isCoin ? '24h' : days === 365 ? '1y' : `${days}d`);
