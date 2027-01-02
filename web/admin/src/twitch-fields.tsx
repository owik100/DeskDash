import { useEffect, useState } from 'react';

import type { TwitchSettings } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote } from './components';
import { useAdmin } from './use-admin';

/** How often the panel looks whether the user has confirmed the code. */
const LOOK_MS = 2_000;

/** The Twitch account that the followers of Twitch channels need: connected by a code the user confirms on twitch.tv. */
export function TwitchFields() {
  const { data: saved, error: loadError, reload } = useAdmin<TwitchSettings>('/api/admin/twitch');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminError>();
  const waiting = saved?.code != null;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, LOOK_MS);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  async function ask(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError(undefined);
    try {
      await adminFetch<TwitchSettings>('/api/admin/twitch', { method });
      reload();
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setBusy(false);
    }
  }

  if (!saved) return loadError ? <ErrorNote error={loadError} /> : null;

  const state = waiting
    ? { badge: 'needsSetup', label: 'Waiting for you' }
    : saved.connected
      ? { badge: 'available', label: 'Connected' }
      : { badge: 'unsupported', label: 'Not connected' };
  return (
    <div className="card setting-rows">
      <div className="setting">
        <div className="grow">
          <div className="setting-label">Twitch account</div>
          <div className="setting-description" role="status">
            {waiting && saved.url ? (
              <>
                Open{' '}
                <a href={saved.url} target="_blank" rel="noreferrer">
                  Twitch
                </a>
                , check that the code there is <strong>{saved.code}</strong>, and confirm it.
              </>
            ) : (
              <>
                {saved.problem && <span className="warning-text">{saved.problem} </span>}
                Twitch says how many follow a channel only to someone signed in. You confirm it on Twitch, and DeskDash gets no password
                and no permission: it can only read what is public.
              </>
            )}
          </div>
        </div>
        <span className={`badge ${state.badge}`}>{state.label}</span>
        {!saved.connected && !waiting && (
          <button type="button" className="primary" disabled={busy} onClick={() => void ask('POST')}>
            Connect
          </button>
        )}
        {(saved.connected || waiting) && (
          <button type="button" className="ghost" disabled={busy} onClick={() => void ask('DELETE')}>
            {waiting ? 'Cancel' : 'Disconnect'}
          </button>
        )}
      </div>
      {error && <ErrorNote error={error} />}
    </div>
  );
}
