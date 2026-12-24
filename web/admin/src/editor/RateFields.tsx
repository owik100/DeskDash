import { useEffect, useMemo, useState } from 'react';

import type { DashboardWidget } from '@protocol/types';

import { adminFetch } from '../api';
import type { CoinChoice, CurrencyChoice } from '../admin-types';
import { ratePairOf } from '../../../../mobile/lib/rates/span.ts';
import { DataPicker, type DataChoice } from './DataPicker';
import { Field } from './fields';
import { setRatePair } from './model';
import type { KeyGroup } from './presets';

/** A list from the server, asked for when a widget that needs it is selected; no path: none needed. */
function useList<T>(path: string | undefined): { list: readonly T[]; error: string | undefined } {
  const [state, setState] = useState<{ path?: string; list: readonly T[]; error?: string }>({ list: [] });

  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    adminFetch<T[]>(path, { signal: abort.signal })
      .then(list => {
        if (!abort.signal.aborted) setState({ path, list });
      })
      .catch((failure: unknown) => {
        if (!abort.signal.aborted) setState({ path, list: [], error: failure instanceof Error ? failure.message : String(failure) });
      });
    return () => abort.abort();
  }, [path]);

  return state.path === path ? { list: state.list, error: state.error } : { list: [], error: undefined };
}

const oneGroup = (group: string, keys: DataChoice[]): KeyGroup<DataChoice>[] => (keys.length > 0 ? [{ group, keys }] : []);

/** What a rate widget shows: a currency or a cryptocurrency, and the currency it is priced in; and where the rates come from. */
export function RateFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const pair = ratePairOf(widget.bind.value);
  const coin = pair?.coin === true;
  const currencies = useList<CurrencyChoice>('/api/admin/rates/currencies');
  const coins = useList<CoinChoice>(coin ? '/api/admin/rates/coins' : undefined);

  const bases = useMemo(
    () =>
      coin
        ? oneGroup('Cryptocurrencies, the biggest first', coins.list.map(c => ({ key: c.id, label: `${c.symbol} · ${c.name}` })))
        : oneGroup('Currencies', currencies.list.map(currencyChoice)),
    [coin, coins.list, currencies.list],
  );
  const quotes = useMemo(() => oneGroup('Currencies', currencies.list.filter(c => !coin || c.forCoins).map(currencyChoice)), [coin, currencies.list]);
  if (!pair) return null;
  const error = coins.error ?? currencies.error;

  return (
    <>
      <Field label={coin ? 'Cryptocurrency' : 'Currency'} group>
        <DataPicker
          value={pair.base}
          groups={bases}
          // Not among the biggest coins, or the list did not come: its id still names it.
          unknown={coin ? pair.base : pair.base.toUpperCase()}
          onPick={base => onChange(setRatePair(widget, { base }))}
        />
        {error && <span className="field-error">{error}</span>}
      </Field>
      {/* Not for a cryptocurrency: nothing is priced in one. */}
      {!coin && (
        <div className="rate-swap">
          <button
            type="button"
            className="icon-button"
            aria-label="Swap the two currencies"
            title={`Swap: show ${pair.quote.toUpperCase()} in ${pair.base.toUpperCase()}`}
            onClick={() => onChange(setRatePair(widget, { base: pair.quote, quote: pair.base }))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M8 4v16M4 16l4 4l4-4M16 20V4M12 8l4-4l4 4" />
            </svg>
          </button>
        </div>
      )}
      <Field label="Priced in" group>
        <DataPicker value={pair.quote} groups={quotes} unknown={pair.quote.toUpperCase()} onPick={quote => onChange(setRatePair(widget, { quote }))} />
        <RatesSource coin={coin} />
      </Field>
    </>
  );
}

const currencyChoice = (c: CurrencyChoice): DataChoice => ({ key: c.code.toLowerCase(), label: `${c.code} · ${c.name}` });

/** Where the rates come from (CoinGecko asks to be named), and what is sent for them. */
function RatesSource({ coin }: { coin: boolean }) {
  return coin ? (
    <span className="muted small">
      Data provided by{' '}
      <a href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">
        CoinGecko
      </a>
      , every 5 minutes. Your PC sends it only which cryptocurrency and currency you chose.
    </span>
  ) : (
    <span className="muted small">
      Rates of the European Central Bank, one each working day, from{' '}
      <a href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer">
        Frankfurter
      </a>
      . Your PC sends it only which currencies you chose.
    </span>
  );
}
