import { useEffect } from 'react';

import type { ObsSettings } from './admin-types';
import { ErrorNote } from './components';
import { Setting } from './data-source-fields';
import { SETTINGS_ADDRESS } from './sections';
import { obsDraft, obsPortError, type ObsDraft } from './settings-form';
import { useAdmin } from './use-admin';

const STATES: Record<ObsSettings['state'], { label: string; badge: string; text: string }> = {
  ready: { label: 'Connected', badge: 'available', text: 'DeskDash is connected to OBS.' },
  off: { label: 'OBS is off', badge: 'unsupported', text: 'DeskDash connects when OBS runs.' },
  setup: { label: 'Needs setup', badge: 'needsSetup', text: '' },
};

/** How often the state is read again while it is shown: OBS may be started or set up meanwhile. */
const REFRESH_MS = 5_000;

/**
 * The port and password of OBS, saved with the page's Save (the page keeps the draft); the server then connects, and the
 * State row says whether it went. It never gives the password back, so the field is empty and only says that one is saved.
 */
export function ObsFields({
  draft,
  onChange,
  saves,
}: {
  draft: ObsDraft | undefined;
  onChange: (draft: ObsDraft | undefined) => void;
  /** Counts the saves: after one the state is read again at once. */
  saves: number;
}) {
  const { data: saved, error, reload } = useAdmin<ObsSettings>('/api/admin/obs', REFRESH_MS);
  useEffect(() => {
    if (saves > 0) reload();
  }, [saves, reload]);

  if (!saved) return error ? <ErrorNote error={error} /> : null;

  const state = STATES[saved.state];
  const shown = draft ?? { port: String(saved.port) };
  const change = (next: Partial<ObsDraft>) => onChange(obsDraft(saved.port, { ...shown, ...next }));
  const removed = shown.password === '';
  const portError = obsPortError(draft);
  return (
    <div className="card setting-rows">
      <Setting id="obsPassword" label="Password" description="In OBS: Tools → WebSocket Server Settings. Turn the server on there, then Show Connect Info.">
        <div className="inline">
          <input
            id="obsPassword"
            type="password"
            className="input"
            autoComplete="off"
            value={shown.password ?? ''}
            placeholder={removed ? 'Removed when you save' : saved.hasPassword ? 'Saved' : 'None'}
            onChange={e => change({ password: e.target.value || undefined })}
          />
          {saved.hasPassword && !removed && (
            <button type="button" className="ghost" onClick={() => change({ password: '' })}>
              Forget
            </button>
          )}
        </div>
      </Setting>
      <Setting id="obsPort" label="Port" description="4455 unless you changed it in OBS." error={portError}>
        <input
          id="obsPort"
          className="input narrow"
          inputMode="numeric"
          value={shown.port}
          aria-invalid={portError ? true : undefined}
          onChange={e => change({ port: e.target.value })}
        />
      </Setting>
      <div className="setting">
        <div className="grow">
          <div className="setting-label">State</div>
          <div className="setting-description">{saved.state === 'setup' ? saved.message : state.text}</div>
        </div>
        <span className={`badge ${state.badge}`}>{state.label}</span>
      </div>
    </div>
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
