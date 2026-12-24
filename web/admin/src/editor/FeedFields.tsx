import { useEffect, useMemo, useState, type FormEvent } from 'react';

import type { DashboardWidget } from '@protocol/types';

import { adminFetch } from '../api';
import type { FeedChoice } from '../admin-types';
import { DataPicker } from './DataPicker';
import { Field } from './fields';
import { setBind } from './model';

const FEEDS = '/api/admin/feeds';

const textOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** The feed of a news widget: one of those added before, or a new one by its address; and what is asked for it. */
export function FeedFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const [feeds, setFeeds] = useState<readonly FeedChoice[]>();
  const [listError, setListError] = useState<string>();
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const key = widget.bind.value;
  const chosen = feeds?.find(f => f.key === key);
  const groups = useMemo(
    () => (feeds && feeds.length > 0 ? [{ group: 'Your feeds', keys: feeds.map(f => ({ key: f.key, label: f.name, note: ` ${hostOf(f.url)}` })) }] : []),
    [feeds],
  );

  useEffect(() => {
    const abort = new AbortController();
    adminFetch<FeedChoice[]>(FEEDS, { signal: abort.signal })
      .then(list => {
        if (!abort.signal.aborted) setFeeds(list);
      })
      .catch((failure: unknown) => {
        if (!abort.signal.aborted) setListError(textOf(failure));
      });
    return () => abort.abort();
  }, []);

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
    if (!url || busy) return;
    void run(async () => {
      const added = await adminFetch<FeedChoice>(FEEDS, { method: 'POST', json: { url } });
      setFeeds(list => [...(list ?? []).filter(f => f.id !== added.id), added]);
      setAddress('');
      onChange(setBind(widget, 'value', added.key));
    });
  }

  function remove(feed: FeedChoice) {
    if (!window.confirm(`Remove "${feed.name}" from your feeds? Widgets that show it on any dashboard get no news until you add it again.`)) return;
    void run(async () => {
      await adminFetch(`${FEEDS}/${encodeURIComponent(feed.id)}`, { method: 'DELETE' });
      setFeeds(list => list?.filter(f => f.id !== feed.id));
      onChange(setBind(widget, 'value', undefined));
    });
  }

  return (
    <>
      {(groups.length > 0 || key !== undefined) && (
        <Field label="Feed" group>
          <DataPicker
            value={key ?? ''}
            groups={groups}
            empty={key === undefined ? 'Choose…' : undefined}
            // Removed, or the dashboard came from another PC.
            unknown={feeds ? 'Not in your feeds' : '…'}
            invalid={key === undefined}
            onPick={picked => picked && onChange(setBind(widget, 'value', picked))}
          />
          {chosen && (
            <span className="muted small feed-chosen">
              <span className="ellipsis" title={chosen.url}>
                {chosen.url}
              </span>
              <button type="button" className="link" disabled={busy} onClick={() => remove(chosen)}>
                Remove
              </button>
            </span>
          )}
        </Field>
      )}
      {listError && <p className="field-error">{listError}</p>}
      <Field label="Add a feed" group>
        <form className="feed-add" onSubmit={add}>
          <input
            className="input"
            value={address}
            placeholder="Address of a site"
            aria-label="Address of a site or of its feed"
            maxLength={2000}
            // Not type="url": that wants https:// typed.
            inputMode="url"
            autoCapitalize="off"
            spellCheck={false}
            onChange={event => {
              setAddress(event.target.value);
              setError(undefined);
            }}
          />
          <button type="submit" className="ghost" disabled={busy || address.trim() === ''}>
            {busy ? 'Wait…' : 'Add'}
          </button>
        </form>
        {error && (
          <span className="field-error" role="status">
            {error}
          </span>
        )}
        <span className="muted small">
          A news site, a blog or the address of an RSS or Atom feed. Your PC reads it from the site every 15 minutes while a device or this editor shows it. The address stays on your PC.
        </span>
      </Field>
    </>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}
