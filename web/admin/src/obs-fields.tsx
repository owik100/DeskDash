import { useState } from 'react';

import type { ObsSettings } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote } from './components';
import { Setting } from './data-source-fields';
import { SETTINGS_ADDRESS } from './sections';
import { useAdmin } from './use-admin';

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
export function ObsFields() {
  const current = useAdmin<ObsSettings>('/api/admin/obs', REFRESH_MS);
  const [port, setPort] = useState<string>();
  const [password, setPassword] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminError>();

  async function send(change: { port: number; password?: string }) {
    setBusy(true);
    setError(undefined);
    try {
      await adminFetch<ObsSettings>('/api/admin/obs', { method: 'PUT', json: change });
      current.reload();
      setPort(undefined);
      setPassword(undefined);
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setBusy(false);
    }
  }

  const saved = current.data;
  if (!saved) return current.error ? <ErrorNote error={current.error} /> : null;

  const state = STATES[saved.state];
  const portNow = port ?? String(saved.port);
  return (
    <form
      className="card setting-rows"
      onSubmit={event => {
        event.preventDefault();
        void send({ port: Number(portNow), password });
      }}>
      <Setting id="obsPassword" label="Password" description="In OBS: Tools → WebSocket Server Settings. Turn the server on there, then Show Connect Info.">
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
      <Setting id="obsPort" label="Port" description="4455 unless you changed it in OBS.">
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

/** In the editor, under an OBS widget: whether OBS answers, and where its password goes. */
export function ObsNote() {
  const { data } = useAdmin<ObsSettings>('/api/admin/obs', REFRESH_MS);
  if (!data) return null;
  return (
    <p className={data.state === 'setup' ? 'option-note warning-text' : 'option-note'}>
      {data.state === 'setup' ? data.message : STATES[data.state].text} <a href={SETTINGS_ADDRESS.sources}>OBS settings</a>
    </p>
  );
}
