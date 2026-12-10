import { useEffect, useMemo, useState, type ReactNode } from 'react';

import type { AdminSettings, AdminStatus, UsbDevice, UsbStatus } from '../admin-types';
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

          {/* The port the server really listens on: Server.Port may differ while Visual Studio sets the address. */}
          <UsbSection form={form} update={update} usb={status.data?.usb} port={status.data?.usb.port ?? current.running.port} />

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

const USB_STATES: Record<UsbStatus['state'], { label: string; badge: string }> = {
  off: { label: 'Off', badge: 'unsupported' },
  noAdb: { label: 'adb not found', badge: 'needsSetup' },
  starting: { label: 'Starting', badge: 'unsupported' },
  watching: { label: 'Watching', badge: 'available' },
  error: { label: 'Error', badge: 'needsSetup' },
};

/** Phones on a USB cable: the switch, adb's path, what the server sees, or the command to type by hand. */
function UsbSection(props: {
  form: SettingsForm;
  update: (change: Partial<SettingsForm>) => void;
  usb: UsbStatus | undefined;
  port: number;
}) {
  const { form, update, usb, port } = props;
  const [copied, setCopied] = useState(false);

  return (
    <section className="card">
      <h2>Phones on USB (Android)</h2>
      <p className="muted">
        With a USB cable the phone reaches this computer also without Wi-Fi: adb reverse makes the phone's{' '}
        <span className="mono">localhost:{port}</span> lead here. The phone needs USB debugging (Developer options), and
        this computer needs adb (Android platform-tools). In the app, set the server to{' '}
        <span className="mono">localhost:{port}</span>.
      </p>
      <label className="check">
        <input type="checkbox" checked={form.usbAutoForward} onChange={e => update({ usbAutoForward: e.target.checked })} />
        <span>
          Set up USB phones automatically
          <span className="muted small block">
            The server starts the adb server (a program of its own, shared with Android Studio) and runs adb reverse
            whenever a phone is plugged in. While this is on, the admin panel also needs its key, which this browser
            already has.
          </span>
        </span>
      </label>

      {form.usbAutoForward && (
        <Field id="adbPath" label="adb" hint="Empty: found in PATH, ANDROID_HOME or Android Studio's SDK folder. A folder works too.">
          <input
            id="adbPath"
            className="input wide mono"
            value={form.adbPath}
            placeholder="found automatically"
            spellCheck={false}
            onChange={e => update({ adbPath: e.target.value })}
          />
        </Field>
      )}

      {form.usbAutoForward && (
        <ol className="setup-steps">
          <li>
            On the phone: Developer options → USB debugging on, then plug in the cable and allow this computer on the
            phone&apos;s screen.
          </li>
          <li>
            In the app, set the server to <span className="mono">localhost:{port}</span>. Only this address goes
            through the cable; with Wi-Fi off, a Wi-Fi address (192.168…) can&apos;t connect.
          </li>
          <li>
            To pair through the cable, type <span className="mono">localhost:{port}</span> and the code in the
            app&apos;s Pair screen. Scanning the QR code with Wi-Fi on pairs over Wi-Fi and keeps the Wi-Fi address:
            change it to localhost afterwards.
          </li>
          <li>
            Check: <span className="mono">http://localhost:{port}/app</span> in the phone&apos;s browser opens a
            DeskDash page.
          </li>
        </ol>
      )}

      {usb && usb.state !== 'off' && (
        <>
          <p className="row-line status-line">
            <span className="muted">{usb.message ?? (usb.adb ? `adb: ${usb.adb}` : 'Looking for adb…')}</span>
            <span className={`badge ${USB_STATES[usb.state].badge}`}>{USB_STATES[usb.state].label}</span>
          </p>
          {usb.state === 'watching' && (
            <ul className="rows">
              {usb.devices.length === 0 ? (
                <li className="muted">No phone on a cable. Plug one in with USB debugging on.</li>
              ) : (
                usb.devices.map(d => (
                  <li key={d.serial} className="row-line">
                    <span className="mono">{d.serial}</span>
                    <span className={d.forwarded ? undefined : 'warning-text'}>{usbDeviceText(d, port)}</span>
                  </li>
                ))
              )}
            </ul>
          )}
        </>
      )}

      {usb && !form.usbAutoForward && (
        <div className="hint">
          <p>Or by hand, after every plug-in:</p>
          <div className="command">
            <code className="mono">{usb.manualCommand}</code>
            <button
              type="button"
              className="ghost"
              onClick={() =>
                void navigator.clipboard.writeText(usb.manualCommand).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="warning-text">
            A forward set up by hand is not covered by the admin key: any app on the phone then reaches the admin panel
            as this computer. Prefer the option above.
          </p>
        </div>
      )}
    </section>
  );
}

function usbDeviceText(device: UsbDevice, port: number): string {
  if (device.forwarded) return `Connected: the phone reaches the server at localhost:${port}.`;
  if (device.error) return `adb reverse failed: ${device.error} Unplug and plug in again to retry.`;
  switch (device.state) {
    case 'unauthorized':
      return 'Allow USB debugging on the phone: the prompt on its screen.';
    case 'offline':
      return 'Offline: unplug the cable and plug it in again.';
    case 'device':
      return 'Setting up…';
    default:
      return `adb says "${device.state}".`;
  }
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
