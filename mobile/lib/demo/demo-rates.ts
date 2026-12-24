import type { JsonValue } from '../protocol/types';

/**
 * The exchange rates and prices of coins in the demo: made up from the time, in the shape the server sends
 * (DeskDash.Core RateReport). Nothing is asked on the internet; the amounts are only about right.
 */

/** What one of a currency is in dollars, about, and its name. */
const CURRENCIES: Record<string, readonly [number, string]> = {
  usd: [1, 'US dollar'],
  eur: [1.07, 'Euro'],
  gbp: [1.25, 'British pound'],
  chf: [1.12, 'Swiss franc'],
  pln: [0.241, 'Polish złoty'],
  czk: [0.0439, 'Czech koruna'],
  jpy: [0.0062, 'Japanese yen'],
};

const COINS: Record<string, readonly [number, string, string]> = {
  bitcoin: [48000, 'Bitcoin', 'BTC'],
  ethereum: [1600, 'Ethereum', 'ETH'],
  solana: [84, 'Solana', 'SOL'],
  dogecoin: [0.081, 'Dogecoin', 'DOGE'],
};

const of = <T>(known: Record<string, T>, name: string | undefined): T | undefined => (name !== undefined && Object.hasOwn(known, name) ? known[name] : undefined);

const DAY = 86400;
const STEP = 4 * 3600;

/** The rate at second `t` for a key of a pair; undefined for any other key and for what the demo does not know. */
export function demoRate(key: string, t: number): JsonValue | undefined {
  const [, area, base, quote] = /^(currency|crypto)\.([a-z0-9-]+)_([a-z]{3})\.rate$/.exec(key) ?? [];
  const to = of(CURRENCIES, quote);
  if (!to || base === quote) return undefined;
  // Another course for each pair.
  const shift = [...key].reduce((sum, c) => sum + c.charCodeAt(0), 0);

  if (area === 'currency') {
    const from = of(CURRENCIES, base);
    if (!from) return undefined;
    // One rate a working day.
    const days: number[] = [];
    for (let day = Math.floor(t / DAY); days.length < 22; day--) if (![0, 6].includes(new Date(day * DAY * 1000).getUTCDay())) days.unshift(day);
    const history = days.map(day => digits((from[0] / to[0]) * course(day + shift, 0.012)));
    const date = new Date(days[days.length - 1] * DAY * 1000).toISOString().slice(0, 10);
    return report(t, base.toUpperCase(), from[1], quote, history, 1, date, 30);
  }

  const coin = of(COINS, base);
  if (!coin) return undefined;
  // Every five minutes a new price, as the real ones.
  const now = Math.floor(t / 300) * 300;
  const history = Array.from({ length: 42 }, (_, i) => digits((coin[0] / to[0]) * course((now - (41 - i) * STEP) / STEP + shift, 0.045)));
  return report(now, coin[2], coin[1], quote, history, DAY / STEP, null, 7);
}

/** Slow waves with quicker ones on them, around 1. */
const course = (step: number, swing: number) => 1 + swing * (0.6 * Math.sin(step / 7) + 0.25 * Math.sin(step / 2.3) + 0.15 * Math.sin(step * 1.7));

const digits = (n: number) => Number(n.toPrecision(6));

function report(at: number, base: string, name: string, quote: string, history: number[], back: number, date: string | null, days: number): JsonValue {
  const rate = history[history.length - 1];
  const change = Math.round((rate / history[history.length - 1 - back] - 1) * 1e5) / 1e3;
  return { at, base, name, quote: quote.toUpperCase(), rate, change, date, history, days };
}
