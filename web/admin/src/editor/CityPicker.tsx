import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { adminFetch } from '../api';
import type { WeatherPlace } from '../admin-types';
import type { City } from './model';
import { usePopover } from './popover';

/** After the last letter typed the search waits this long, so a name typed is one question and not one per letter. */
const WAIT_MS = 350;
const MIN_LETTERS = 2;

type Search =
  | { state: 'idle' | 'searching' }
  | { state: 'found'; places: readonly WeatherPlace[] }
  | { state: 'failed'; error: string };

/**
 * The city of a weather or an air widget: a click opens a search by name (the server asks Open-Meteo), with the region and the
 * country of each place found. Until a name is typed it offers the other cities of the dashboard. Arrows move, Enter picks, Escape closes.
 */
export function CityPicker({
  name,
  chosen,
  cities,
  onPick,
}: {
  name: string | undefined;
  chosen: boolean;
  /** The other cities the dashboard shows. */
  cities: readonly City[];
  onPick: (place: City) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ state: 'idle' });
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const place = usePopover(open, close, button, pop);
  const text = query.trim();
  const known = search.state === 'idle' && cities.length > 0;
  const places: readonly (City & Partial<WeatherPlace>)[] = search.state === 'found' ? search.places : known ? cities : [];

  useEffect(() => {
    if (!open || text.length < MIN_LETTERS) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const language = navigator.language.slice(0, 2);
      adminFetch<WeatherPlace[]>(`/api/admin/weather/places?name=${encodeURIComponent(text)}&lang=${encodeURIComponent(language)}`, { signal: abort.signal })
        .then(found => {
          if (abort.signal.aborted) return;
          setSearch({ state: 'found', places: found });
          setActive(0);
        })
        .catch((failure: unknown) => {
          if (!abort.signal.aborted) setSearch({ state: 'failed', error: failure instanceof Error ? failure.message : String(failure) });
        });
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [open, text]);

  function type(value: string) {
    setQuery(value);
    // The places of the last name go at once: Enter must not pick one of them for the new name.
    if (value.trim() !== text) {
      setSearch({ state: value.trim().length < MIN_LETTERS ? 'idle' : 'searching' });
      setActive(0);
    }
  }

  function show() {
    setQuery('');
    setSearch({ state: 'idle' });
    setActive(0);
    setOpen(true);
  }

  function pick(found: City) {
    setOpen(false);
    button.current?.focus();
    onPick(found);
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(a => Math.min(places.length - 1, Math.max(0, a + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (places[active]) pick(places[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    }
  }

  const message =
    search.state === 'searching'
      ? 'Searching…'
      : search.state === 'failed'
        ? search.error
        : search.state === 'found' && places.length === 0
          ? 'No city with this name.'
          : undefined;

  return (
    <div className="picker">
      <button
        ref={button}
        type="button"
        className="input picker-button"
        aria-label="City"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={!chosen}
        onClick={() => (open ? setOpen(false) : show())}>
        <span className={chosen ? undefined : 'muted'}>{chosen ? (name ?? 'A place without a name') : 'Choose…'}</span>
        <span className="muted" aria-hidden>
          ▾
        </span>
      </button>
      {open &&
        createPortal(
          <div className="picker-pop" ref={pop} style={place}>
            <input
              className="input"
              autoFocus
              value={query}
              placeholder="Type a city"
              aria-label="Search for a city"
              maxLength={100}
              onChange={event => type(event.target.value)}
              onKeyDown={onKey}
            />
            {message && (
              <p className={search.state === 'failed' ? 'field-error picker-message' : 'muted picker-message'} role="status">
                {message}
              </p>
            )}
            {known && <p className="picker-group">On this dashboard</p>}
            {places.length > 0 && (
              <ul className="picker-list" role="listbox" aria-label="Cities">
                {places.map((found, i) => (
                  <li
                    key={`${found.key}${i}`}
                    role="option"
                    aria-selected={false}
                    data-active={i === active}
                    className="picker-option"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(found)}>
                    <span>
                      {found.name} <span className="muted">{[found.region, found.country].filter(Boolean).join(', ')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
