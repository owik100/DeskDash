import { useEffect, useMemo, useState, type FormEvent } from 'react';

import type { DashboardWidget } from '@protocol/types';

import { FEED_SLOTS, feedKeysOf } from '../../../../mobile/lib/feeds/feed.ts';
import { adminFetch } from '../api';
import type { FeedChoice } from '../admin-types';
import { DataPicker } from './DataPicker';
import { Field } from './fields';
import { setFeeds as withFeeds } from './model';

const FEEDS = '/api/admin/feeds';

const textOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/**
 * The feeds of a news widget in the order it shows them: chosen from those added before, or a new one by its address; and
 * what is asked for them.
 */
export function FeedFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const [feeds, setFeeds] = useState<readonly FeedChoice[]>();
  const [listError, setListError] = useState<string>();
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const keys = feedKeysOf(widget.bind);
  const full = keys.length >= FEED_SLOTS.length;
  const shown = keys.join();
  const groups = useMemo(() => {
    const others = (feeds ?? []).filter(f => !shown.split(',').includes(f.key));
    return others.length > 0 ? [{ group: 'Your feeds', keys: others.map(f => ({ key: f.key, label: f.name, note: ` ${hostOf(f.url)}` })) }] : [];
  }, [feeds, shown]);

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

  const change = (next: readonly string[]) => onChange(withFeeds(widget, next));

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
      const added = await adminFetch<FeedChoice>(FEEDS, { method: 'POST', json: { url } });
      setFeeds(list => [...(list ?? []).filter(f => f.id !== added.id), added]);
      setAddress('');
      if (!keys.includes(added.key)) change([...keys, added.key]);
    });
  }

  function forget(feed: FeedChoice) {
    if (!window.confirm(`Remove "${feed.name}" from your feeds? Widgets that show it on any dashboard get no news from it until you add it again.`)) return;
    void run(async () => {
      await adminFetch(`${FEEDS}/${encodeURIComponent(feed.id)}`, { method: 'DELETE' });
      setFeeds(list => list?.filter(f => f.id !== feed.id));
      if (keys.includes(feed.key)) change(keys.filter(k => k !== feed.key));
    });
  }

  /** The feed one place up, changing places with the one there. */
  function up(i: number) {
    const next = [...keys];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    change(next);
  }

  // Cards that may have no room for the line that is tapped (mobile/lib/feeds/feed.ts hasSwitch).
  const { rowSpan = 0, columnSpan = 0 } = widget.position ?? {};
  const small = rowSpan === 1 || (columnSpan === 1 && rowSpan === 2);
  const stuck = keys.length > 1 && small && (widget.config?.rotate ?? 'off') === 'off';

  return (
    <>
      <Field label={keys.length > 1 ? 'Feeds' : 'Feed'} group>
        {/* Before the list: with it the picker is at the right of the label, as in the other fields. */}
        {!full && (groups.length > 0 || keys.length === 0) && (
          <DataPicker
            value=""
            groups={groups}
            empty={keys.length > 0 ? 'Add another…' : feeds?.length === 0 ? 'Add one below' : 'Choose…'}
            invalid={keys.length === 0}
            onPick={picked => picked && change([...keys, picked])}
          />
        )}
        {keys.length > 0 && (
          <ul className="feed-list">
            {keys.map((key, i) => {
              const feed = feeds?.find(f => f.key === key);
              // Removed, or the dashboard came from another PC.
              const name = feed?.name ?? (feeds ? 'Not in your feeds' : '…');
              return (
                <li key={key}>
                  <span className={feed ? 'ellipsis' : 'ellipsis muted'} title={feed?.url}>
                    {name}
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
                    title="Take out of this widget; it stays in your feeds"
                    onClick={() => change(keys.filter(k => k !== key))}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {full && <span className="muted small">{FEED_SLOTS.length} feeds are the most one widget can have.</span>}
        {stuck && <span className="muted small">A card this small may have no room for the line you tap to change the feed. Make it bigger, or turn on Look → Change by itself.</span>}
      </Field>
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
        <span className="muted small">
          A news site, a blog or the address of an RSS or Atom feed. Your PC reads it from the site every 15 minutes while a device or this editor shows it. The address stays on your PC.
        </span>
        {feeds && feeds.length > 0 && (
          <details className="feed-list feed-manage">
            <summary className="muted small">Your feeds ({feeds.length})</summary>
            <ul className="feed-list">
              {feeds.map(feed => (
                <li key={feed.id}>
                  <span className="ellipsis small" title={feed.url}>
                    {feed.name} <span className="muted">{hostOf(feed.url)}</span>
                  </span>
                  <button type="button" className="link small" disabled={busy} aria-label={`Remove ${feed.name} from your feeds`} onClick={() => forget(feed)}>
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

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}
