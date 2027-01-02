import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';

import { adminFetch } from '../api';
import { DataPicker } from './DataPicker';
import { Field } from './fields';

const textOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** A site added on this PC by its address: a news feed or a calendar. */
interface Source {
  id: string;
  name: string;
  /** Its data key. */
  key: string;
}

/**
 * The feeds or calendars of a widget in the order it shows them: chosen from those added before, or a new one by its
 * address, which the server reads and keeps.
 */
export function SourceFields<T extends Source>({
  api,
  one,
  many,
  keys,
  most,
  optional = false,
  onChange,
  hostOf,
  problemOf,
  addressOf,
  dotOf,
  placeholder,
  addressLabel,
  removeText,
  help,
  children,
}: {
  /** Where the server lists them, takes a new one and forgets one. */
  api: string;
  /** "feed", "feeds". */
  one: string;
  many: string;
  /** Those of the widget. */
  keys: readonly string[];
  /** As many as one widget can have. */
  most: number;
  /** The widget shows something without any too. */
  optional?: boolean;
  onChange: (keys: readonly string[]) => void;
  hostOf: (source: T) => string;
  /** Why one of the widget's gives nothing; undefined: all is well. */
  problemOf?: (source: T) => string | undefined;
  /** Its address, shown when the pointer rests on it; left out where it is a secret. */
  addressOf?: (source: T) => string;
  /** The color of the widget's i-th, a CSS color. */
  dotOf?: (i: number) => string;
  placeholder: string;
  addressLabel: string;
  /** What happens to the widgets that show a removed one. */
  removeText: string;
  /** Under the address. */
  help: ReactNode;
  /** Under the list. */
  children?: ReactNode;
}) {
  const [sources, setSources] = useState<readonly T[]>();
  const [listError, setListError] = useState<string>();
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // With one place, another takes it: there is nothing to make room for.
  const single = most === 1;
  const full = !single && keys.length >= most;
  const withNew = (key: string) => (single ? [key] : [...keys, key]);
  const shown = keys.join();
  const groups = useMemo(() => {
    const others = (sources ?? []).filter(s => !shown.split(',').includes(s.key));
    return others.length > 0 ? [{ group: `Your ${many}`, keys: others.map(s => ({ key: s.key, label: s.name, note: ` ${hostOf(s)}` })) }] : [];
  }, [sources, shown, many, hostOf]);

  useEffect(() => {
    const abort = new AbortController();
    adminFetch<T[]>(api, { signal: abort.signal })
      .then(list => {
        if (!abort.signal.aborted) setSources(list);
      })
      .catch((failure: unknown) => {
        if (!abort.signal.aborted) setListError(textOf(failure));
      });
    return () => abort.abort();
  }, [api]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(textOf(failure));
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const url = address.trim();
    if (!url || busy || full) return;
    void run(async () => {
      const added = await adminFetch<T>(api, { method: 'POST', json: { url } });
      setSources(list => [...(list ?? []).filter(s => s.id !== added.id), added]);
      setAddress('');
      if (!keys.includes(added.key)) onChange(withNew(added.key));
    });
  }

  function forget(source: T) {
    if (!window.confirm(`Remove "${source.name}" from your ${many}? ${removeText}`)) return;
    void run(async () => {
      await adminFetch(`${api}/${encodeURIComponent(source.id)}`, { method: 'DELETE' });
      setSources(list => list?.filter(s => s.id !== source.id));
      if (keys.includes(source.key)) onChange(keys.filter(k => k !== source.key));
    });
  }

  /** One place up, changing places with the one there. */
  function up(i: number) {
    const next = [...keys];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  }

  return (
    <>
      <Field label={capital(keys.length > 1 ? many : one)} group>
        {/* Before the list: with it the picker is at the right of the label, as in the other fields. */}
        {!full && (groups.length > 0 || keys.length === 0) && (
          <DataPicker
            value=""
            groups={groups}
            empty={keys.length > 0 ? (single ? 'Change…' : 'Add another…') : sources?.length === 0 ? 'Add one below' : optional ? 'None' : 'Choose…'}
            invalid={keys.length === 0 && !optional}
            onPick={picked => picked && onChange(withNew(picked))}
          />
        )}
        {keys.length > 0 && (
          <ul className="source-list">
            {keys.map((key, i) => {
              const source = sources?.find(s => s.key === key);
              // Removed, or the dashboard came from another PC.
              const name = source?.name ?? (sources ? `Not in your ${many}` : '…');
              const problem = source && problemOf?.(source);
              return (
                <li key={key}>
                  {dotOf && <span className="source-dot" style={{ background: dotOf(i) }} aria-hidden />}
                  <span className={source ? 'ellipsis' : 'ellipsis muted'} title={source && addressOf?.(source)}>
                    {name}
                    {problem && <span className="field-error"> {problem}</span>}
                  </span>
                  {i > 0 && (
                    <button type="button" className="icon-button" aria-label={`Move ${name} up`} title="Move up" onClick={() => up(i)}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M12 19V5M6 11l6-6l6 6" />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button danger-icon"
                    aria-label={`Take ${name} out of this widget`}
                    title={`Take out of this widget; it stays in your ${many}`}
                    onClick={() => onChange(keys.filter(k => k !== key))}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {full && <span className="muted small">{most} {many} are the most one widget can have.</span>}
        {children}
      </Field>
      {listError && <p className="field-error">{listError}</p>}
      <Field label={`Add a ${one}`} group>
        <form className="source-add" onSubmit={add}>
          <input
            className="input"
            value={address}
            placeholder={placeholder}
            aria-label={addressLabel}
            maxLength={2000}
            // Not type="url": that wants https:// typed.
            inputMode="url"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            disabled={full}
            onChange={event => {
              setAddress(event.target.value);
              setError(undefined);
            }}
          />
          <button type="submit" className="ghost" disabled={busy || full || address.trim() === ''}>
            {busy ? 'Wait…' : 'Add'}
          </button>
        </form>
        {error && (
          <span className="field-error" role="status">
            {error}
          </span>
        )}
        <div className="muted small source-text">{help}</div>
        {sources && sources.length > 0 && (
          <details className="source-list source-manage">
            <summary className="muted small">Your {many} ({sources.length})</summary>
            <ul className="source-list">
              {sources.map(source => (
                <li key={source.id}>
                  <span className="ellipsis small" title={addressOf?.(source)}>
                    {source.name} <span className="muted">{hostOf(source)}</span>
                  </span>
                  <button type="button" className="link small" disabled={busy} aria-label={`Remove ${source.name} from your ${many}`} onClick={() => forget(source)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Field>
    </>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
