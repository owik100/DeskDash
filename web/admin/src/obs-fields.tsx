import { useEffect, useState } from 'react';

import type { ObsSettings } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote } from './components';
import { Setting } from './data-source-fields';

const STATES: Record<ObsSettings['state'], { label: string; badge: string; text: string }> = {
  ready: { label: 'Connected', badge: 'available', text: 'DeskDash is connected to OBS.' },
  off: { label: 'OBS is off', badge: 'unsupported', text: 'DeskDash connects when OBS runs.' },
  setup: { label: 'Needs setup', badge: 'needsSetup', text: '' },
};

/** How often the state is read again while it is shown: OBS may be started or set up meanwhile. */
const REFRESH_MS = 5_000;

/**
 * The port and password of OBS, saved with a button of their own: that also connects, and says at once whether it went.
 * The server never gives the password back, so the field is empty and only says that one is saved.
 */
export function ObsFields({ compact }: { compact?: boolean }) {
  const [saved, setSaved] = useState<ObsSettings>();
  const [port, setPort] = useState<string>();
  const [password, setPassword] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminError>();

  useEffect(() => {
    let live = true;
    const load = () =>
      adminFetch<ObsSettings>('/api/admin/obs').then(
        answer => {
          if (!live) return;
          setSaved(answer);
          setError(undefined);
        },
        (reason: unknown) => live && setError(reason instanceof AdminError ? reason : new AdminError(String(reason), 0)),
      );
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  async function send(change: { port: number; password?: string }) {
    setBusy(true);
    setError(undefined);
    try {
      setSaved(await adminFetch<ObsSettings>('/api/admin/obs', { method: 'PUT', json: change }));
      setPort(undefined);
      setPassword(undefined);
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setBusy(false);
    }
  }

  if (!saved) return error ? <ErrorNote error={error} /> : null;

  const state = STATES[saved.state];
  const portNow = port ?? String(saved.port);
  return (
    <form
      className="card setting-rows"
      onSubmit={event => {
        event.preventDefault();
        void send({ port: Number(portNow), password });
      }}>
      <Setting id="obsPassword" label="Password" description="In OBS: Tools → WebSocket Server Settings. Turn the server on there, then Show Connect Info." below={compact}>
        <div className="inline">
          <input
            id="obsPassword"
            type="password"
            className="input"
            autoComplete="off"
            value={password ?? ''}
            placeholder={saved.hasPassword ? 'Saved' : 'None'}
            onChange={e => setPassword(e.target.value || undefined)}
          />
          {saved.hasPassword && (
            <button type="button" className="ghost" disabled={busy} onClick={() => void send({ port: saved.port, password: '' })}>
              Forget
            </button>
          )}
        </div>
      </Setting>
      <Setting id="obsPort" label="Port" description="4455 unless you changed it in OBS." below={compact}>
        <input
          id="obsPort"
          type="number"
          className="input narrow"
          required
          min={1}
          max={65535}
          value={portNow}
          onChange={e => setPort(e.target.value)}
        />
      </Setting>
      <div className="setting">
        <div className="grow">
          <div className="setting-label">State</div>
          <div className="setting-description">{saved.state === 'setup' ? saved.message : state.text}</div>
        </div>
        <span className={`badge ${state.badge}`}>{state.label}</span>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Connecting…' : 'Save and connect'}
        </button>
      </div>
      {error && <ErrorNote error={error} />}
    </form>
  );
}
