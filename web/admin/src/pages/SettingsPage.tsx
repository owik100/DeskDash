import { useEffect, useMemo, useState, type ReactNode } from 'react';

import type { AdminSettings, AdminStatus } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, SetupNote } from '../components';
import { useAdmin } from '../use-admin';
import { DEFAULT_LHM_URL, changesTheAddress, formFrom, isChanged, toSettings, validate, type SettingsForm } from '../settings-form';

const STATE_LABELS = { available: 'Available', needsSetup: 'Needs setup', unsupported: 'Unsupported' } as const;

export function SettingsPage() {
  const settings = useAdmin<AdminSettings>('/api/admin/settings');
  const status = useAdmin<AdminStatus>('/api/admin/status', 5_000);

  // The last saved state (what the server answered) and the form being edited.
  const [saved, setSaved] = useState<AdminSettings>();
  const [form, setForm] = useState<SettingsForm>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedAt, setSavedAt] = useState<number>();

  const current = saved ?? settings.data;
  const baseline = useMemo(() => (current ? formFrom(current.settings) : undefined), [current]);

  // Fill the form once the answer is in, and again after a save or revert (form set to undefined).
  useEffect(() => {
    if (baseline && !form) setForm(baseline);
  }, [baseline, form]);

  const errors = useMemo(() => (form ? validate(form) : {}), [form]);
  const changed = form && baseline ? isChanged(form, baseline) : false;
  const valid = Object.keys(errors).length === 0;

  // Leaving the page (reload, closing the tab) with unsaved changes asks first.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  async function save() {
    if (!form || !valid) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      const answer = await adminFetch<AdminSettings>('/api/admin/settings', { method: 'PUT', json: toSettings(form) });
      setSaved(answer);
      setForm(undefined);
      setSavedAt(Date.now());
      // The CPU temperature source may have changed: its state is known after the first read (about a second).
      window.setTimeout(status.reload, 1_500);
    } catch (failure) {
      setSaveError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setSaving(false);
    }
  }

  function revert() {
    setForm(undefined);
    setSaveError(undefined);
  }

  const update = (change: Partial<SettingsForm>) => {
    setSavedAt(undefined);
    setForm(f => (f ? { ...f, ...change } : f));
  };

  const loadError = settings.error;
  const cpuTemperature = status.data?.features.find(f => f.feature === 'cpuTemperature');

  return (
    <>
      <header className="page-head">
        <h1>Settings</h1>
        <p className="muted">
          The server's own settings. Widget options, such as the warning and critical levels, belong to each widget:
          they are set in the editor.
        </p>
        <p className="muted">
          Saved to <span className="mono">{current?.file ?? 'settings.json'}</span>. Changes apply at once, except the
          port.
        </p>
      </header>

      {loadError && <ErrorNote error={loadError} />}

      {current?.fileError && (
        <div className="error-note" role="alert">
          <p className="strong">settings.json has an error, so the server keeps the settings it had.</p>
          <p className="mono">{current.fileError}</p>
          <p className="muted">Fix the file (or delete it to start from the defaults), then reload this page. Saving is off until then.</p>
        </div>
      )}

      {current && current.problems.length > 0 && (
        <section className="card problems">
          <h2>Values the server can't use</h2>
          <ul className="rows">
            {current.problems.map(p => (
              <li key={p}>
                <span className="problem">{p}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {current?.restartRequired && (
        <div className="notice" role="status">
          <p className="strong">Restart the server to apply the new address.</p>
          <p>
            It listens on port {current.running.port}; after a restart on port {current.settings.server.port}.
          </p>
        </div>
      )}

      {form && current && (
        <form
          className="settings"
          onSubmit={event => {
            event.preventDefault();
            void save();
          }}
        >
          <section className="card">
            <h2>Server</h2>
            {current.running.addressOverride && (
              <p className="hint">
                The address comes from <span className="mono">--urls</span> or <span className="mono">ASPNETCORE_URLS</span>{' '}
                (<span className="mono">{current.running.addressOverride}</span>; Visual Studio sets it from
                launchSettings.json). The port below applies when the server runs without it.
              </p>
            )}
            <Field id="port" label="Port" error={errors.port} hint="Applies after a restart.">
              <input
                id="port"
                className="input narrow"
                inputMode="numeric"
                value={form.port}
                aria-invalid={errors.port ? true : undefined}
                onChange={e => update({ port: e.target.value })}
              />
            </Field>
            {baseline && changesTheAddress(form, baseline) && (
              <p className="warning-text">
                After the restart connected phones lose the connection: set the new port in the app.
              </p>
            )}
          </section>

          <section className="card">
            <h2>CPU temperature</h2>
            <p className="muted">
              Without administrator rights DeskDash reads the CPU temperature from the LibreHardwareMonitor app: start it
              with Options → Remote Web Server → Run. Empty turns this off.
            </p>
            <Field id="dataUrl" label="LibreHardwareMonitor data.json" error={errors.dataUrl}>
              <div className="inline">
                <input
                  id="dataUrl"
                  className="input wide mono"
                  value={form.dataUrl}
                  placeholder="off"
                  spellCheck={false}
                  aria-invalid={errors.dataUrl ? true : undefined}
                  onChange={e => update({ dataUrl: e.target.value })}
                />
                <button type="button" className="ghost" onClick={() => update({ dataUrl: DEFAULT_LHM_URL })}>
                  Default
                </button>
                <button type="button" className="ghost" onClick={() => update({ dataUrl: '' })}>
                  Turn off
                </button>
              </div>
            </Field>
            {cpuTemperature && (
              <p className="row-line status-line">
                <span className="muted">{cpuTemperature.reason ?? 'The CPU temperature is read.'}</span>
                <span className={`badge ${cpuTemperature.state}`}>{STATE_LABELS[cpuTemperature.state]}</span>
              </p>
            )}
            {cpuTemperature?.state === 'needsSetup' && cpuTemperature.steps && (
              <SetupNote reason="To read the CPU temperature:" steps={cpuTemperature.steps} open />
            )}
          </section>

          <div className="save-bar">
            {saveError && <ErrorNote error={saveError} />}
            <div className="save-actions">
              <span className="muted">
                {!changed
                  ? savedAt
                    ? 'Saved.'
                    : 'No changes.'
                  : valid
                    ? 'Unsaved changes.'
                    : 'Fix the marked fields to save.'}
              </span>
              <button type="button" className="ghost" disabled={!changed || saving} onClick={revert}>
                Revert
              </button>
              <button type="submit" className="primary" disabled={!changed || !valid || saving || !!current.fileError}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      )}
    </>
  );
}

function Field(props: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={props.id}>
        {props.label}
      </label>
      {props.children}
      {props.error ? <span className="field-error">{props.error}</span> : props.hint && <span className="muted">{props.hint}</span>}
    </div>
  );
}
