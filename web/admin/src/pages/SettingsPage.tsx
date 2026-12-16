import { useEffect, useMemo, useState, type ReactNode } from 'react';

import type { AdminSettings, AdminStatus, NetworkAdapter, UsbStatus } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading, SetupSteps } from '../components';
import { setLeaveGuard } from '../leave-guard';
import { showSetupAgain } from './StatusPage';
import { useAdmin } from '../use-admin';
import { usbDeviceText } from '../usb-pairing';
import { DEFAULT_LHM_URL, adapterChoices, changesTheAddress, formFrom, isChanged, toSettings, validate, type SettingsForm } from '../settings-form';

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
  const [openError, setOpenError] = useState<AdminError>();

  const current = saved ?? settings.data;
  const baseline = useMemo(() => (current ? formFrom(current.settings) : undefined), [current]);

  // Fill the form once the answer is in, and again after a save or revert (form set to undefined).
  useEffect(() => {
    if (baseline && !form) setForm(baseline);
  }, [baseline, form]);

  const errors = useMemo(() => (form ? validate(form) : {}), [form]);
  const changed = form && baseline ? isChanged(form, baseline) : false;
  const valid = Object.keys(errors).length === 0;

  // Leaving the page (another page of the panel, Back, reload, closing the tab) with unsaved changes asks first.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const stopGuard = setLeaveGuard(() => window.confirm('Leave the settings? Unsaved changes are lost.'));
    return () => {
      window.removeEventListener('beforeunload', warn);
      stopGuard();
    };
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

  async function openFolder() {
    setOpenError(undefined);
    try {
      await adminFetch('/api/admin/data-folder/open', { method: 'POST' });
    } catch (failure) {
      setOpenError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    }
  }

  return (
    <>
      <header className="page-head with-actions">
        <div className="grow">
          <h1>Settings</h1>
          <p className="muted">
            Saved to <span className="mono">{current?.file ?? 'settings.json'}</span>. Changes apply at once, except the
            port.
          </p>
        </div>
        {/* settings.json is in the data folder: the server opens that one, never a path from the page. */}
        <button type="button" className="ghost" onClick={() => void openFolder()}>
          Open folder
        </button>
      </header>

      {loadError && <ErrorNote error={loadError} />}
      {openError && <ErrorNote error={openError} />}
      {!current && !loadError && <Loading />}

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
            It listens on port {current.running.port}; after a restart on port {current.settings.server.port}. Restart it
            with the tray icon (right-click → Restart), or stop and start it where you run it. Then the panel is at{' '}
            <span className="mono">http://localhost:{current.settings.server.port}/admin/</span>.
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
          <section>
            <h2>Server</h2>
            <div className="card setting-rows">
              {current.running.addressOverride && (
                <p className="setting-note">
                  The address comes from <span className="mono">--urls</span> or <span className="mono">ASPNETCORE_URLS</span>{' '}
                  (<span className="mono">{current.running.addressOverride}</span>; Visual Studio sets it from
                  launchSettings.json). The port below applies when the server runs without it.
                </p>
              )}
              <Setting id="port" label="Port" description="Applies after a restart." error={errors.port}>
                <input
                  id="port"
                  className="input narrow"
                  inputMode="numeric"
                  value={form.port}
                  aria-invalid={errors.port ? true : undefined}
                  onChange={e => update({ port: e.target.value })}
                />
              </Setting>
              {baseline && changesTheAddress(form, baseline) && (
                <p className="setting-note warning-text">
                  After the restart connected devices lose the connection: set the new port in the app.
                </p>
              )}
            </div>
          </section>

          <section>
            <h2>CPU temperature</h2>
            <div className="card setting-rows">
              <Setting
                id="dataUrl"
                label="LibreHardwareMonitor data.json"
                description="Where the temperature comes from without administrator rights. Empty turns it off."
                error={errors.dataUrl}
                below>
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
              </Setting>
              {cpuTemperature && (
                <div className="setting">
                  <div className="grow">
                    <div className="setting-label">State</div>
                    <div className="setting-description">{cpuTemperature.reason ?? 'The CPU temperature is read.'}</div>
                    {cpuTemperature.state === 'needsSetup' && cpuTemperature.steps && (
                      <details className="setting-more">
                        <summary>How to set it up</summary>
                        <SetupSteps steps={cpuTemperature.steps} />
                      </details>
                    )}
                  </div>
                  <span className={`badge ${cpuTemperature.state}`}>{STATE_LABELS[cpuTemperature.state]}</span>
                </div>
              )}
            </div>
          </section>

          <NetworkSection form={form} update={update} error={errors.pingHost} />

          {/* The port the server really listens on: Server.Port may differ while Visual Studio sets the address. */}
          <UsbSection form={form} update={update} usb={status.data?.usb} port={status.data?.usb.port ?? current.running.port} />

          <SetupAgainSection />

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

/**
 * Which network card the Network widgets measure (net.down, net.up): automatic, or one chosen card; and where the
 * ping goes (net.ping.time).
 */
function NetworkSection({
  form,
  update,
  error: hostError,
}: {
  form: SettingsForm;
  update: (change: Partial<SettingsForm>) => void;
  error: string | undefined;
}) {
  const [adapters, setAdapters] = useState<NetworkAdapter[]>([]);
  const [error, setError] = useState<AdminError>();

  useEffect(() => {
    let live = true;
    adminFetch<NetworkAdapter[]>('/api/admin/network/adapters').then(
      list => live && setAdapters(list),
      (reason: unknown) => live && reason instanceof AdminError && setError(reason),
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <section>
      <h2>Network</h2>
      <div className="card setting-rows">
        <Setting
          id="networkAdapter"
          label="Network card"
          description="Automatic adds up the physical cards that are connected (Ethernet, Wi-Fi), without virtual ones such as VPN or Hyper-V.">
          <select id="networkAdapter" className="input" value={form.networkAdapter} onChange={e => update({ networkAdapter: e.target.value })}>
            {adapterChoices(adapters, form.networkAdapter).map(choice => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </Setting>
        <Setting
          id="pingHost"
          label="Ping to"
          description="The Ping widget measures the time to this host and back: 1.1.1.1 (Cloudflare), your router, or a game server. Pings go out only while a device shows them. Empty turns the ping off."
          error={hostError}>
          <input
            id="pingHost"
            className="input"
            value={form.pingHost}
            placeholder="Turned off"
            spellCheck={false}
            aria-invalid={hostError ? true : undefined}
            onChange={e => update({ pingHost: e.target.value })}
          />
        </Setting>
        {error && <ErrorNote error={error} />}
      </div>
    </section>
  );
}

/** The first setup's steps on the Status page, again: after Skip setup, or to go through them once more. */
function SetupAgainSection() {
  return (
    <section>
      <h2>Getting started</h2>
      <div className="card setting-rows">
        <div className="setting">
          <div className="grow">
            <div className="setting-label">First setup</div>
            <div className="setting-description">The steps on the Status page: install the app, pair a device, CPU temperature.</div>
          </div>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              showSetupAgain();
              window.location.hash = '#/status';
            }}>
            Show the setup again
          </button>
        </div>
      </div>
    </section>
  );
}

const USB_STATES: Record<UsbStatus['state'], { label: string; badge: string }> = {
  off: { label: 'Off', badge: 'unsupported' },
  noAdb: { label: 'adb not found', badge: 'needsSetup' },
  starting: { label: 'Starting', badge: 'unsupported' },
  watching: { label: 'Watching', badge: 'available' },
  error: { label: 'Error', badge: 'needsSetup' },
};

/**
 * Phones on a USB cable: the switch, adb's path, what the server sees, or the command to type by hand. Usually turned
 * on from the pairing window ("I'm connecting with a USB cable"); here it can be turned off again.
 */
function UsbSection(props: {
  form: SettingsForm;
  update: (change: Partial<SettingsForm>) => void;
  usb: UsbStatus | undefined;
  port: number;
}) {
  const { form, update, usb, port } = props;
  const [copied, setCopied] = useState(false);

  return (
    <section>
      <h2>Devices on USB (Android)</h2>
      <div className="card setting-rows">
        <div className="setting">
          <div className="grow">
            <label className="setting-label" htmlFor="usbAutoForward">
              Set up USB devices automatically
            </label>
            <div className="setting-description">
              Over a cable the device reaches this computer without Wi-Fi (adb reverse to{' '}
              <span className="mono">localhost:{port}</span>). Needs USB debugging on the device and adb here.
            </div>
            <details className="setting-more">
              <summary>More about it</summary>
              <p className="muted">
                The server starts the adb server (a program of its own, shared with Android Studio) and runs adb reverse
                whenever a device is plugged in. While this is on, the admin panel also needs its key, which this
                browser already has. Pairing in Devices with &quot;I&apos;m connecting with a USB cable&quot; ticked turns
                this on.
              </p>
            </details>
          </div>
          <input
            id="usbAutoForward"
            type="checkbox"
            className="switch"
            checked={form.usbAutoForward}
            onChange={e => update({ usbAutoForward: e.target.checked })}
          />
        </div>

        {form.usbAutoForward && (
          <Setting id="adbPath" label="adb" description="Empty: found in PATH, ANDROID_HOME or Android Studio's SDK folder. A folder works too.">
            <input
              id="adbPath"
              className="input mono medium"
              value={form.adbPath}
              placeholder="found automatically"
              spellCheck={false}
              onChange={e => update({ adbPath: e.target.value })}
            />
          </Setting>
        )}

        {usb && usb.state !== 'off' && (
          <div className="setting">
            <div className="grow">
              <div className="setting-label">State</div>
              <div className="setting-description">{usb.message ?? (usb.adb ? `adb: ${usb.adb}` : 'Looking for adb…')}</div>
              {usb.state === 'watching' && (
                <ul className="usb-devices">
                  {usb.devices.length === 0 ? (
                    <li className="muted">No device on a cable. Plug one in with USB debugging on.</li>
                  ) : (
                    usb.devices.map(d => (
                      <li key={d.serial}>
                        <span className="mono">{d.serial}</span>{' '}
                        <span className={d.forwarded ? 'muted' : 'warning-text'}>{usbDeviceText(d, port)}</span>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
            <span className={`badge ${USB_STATES[usb.state].badge}`}>{USB_STATES[usb.state].label}</span>
          </div>
        )}

        {form.usbAutoForward && (
          <details className="setting setting-more block-details">
            <summary>How to connect a device by cable</summary>
            <ol className="setup-steps">
              <li>
                On the device: Developer options → USB debugging on, then plug in the cable and allow this computer on
                the device&apos;s screen.
              </li>
              <li>
                Pair in Devices → Pair a device with &quot;I&apos;m connecting with a USB cable&quot; ticked: the code then
                carries <span className="mono">localhost:{port}</span>, the only address that goes through the cable. Or
                type that address and the code in the app.
              </li>
              <li>
                Check: <span className="mono">http://localhost:{port}/app</span> in the device&apos;s browser opens a
                DeskDash page.
              </li>
            </ol>
          </details>
        )}

        {usb && !form.usbAutoForward && (
          <details className="setting setting-more block-details">
            <summary>Or set it up by hand, after every plug-in</summary>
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
              A forward set up by hand is not covered by the admin key: any app on the device then reaches the admin
              panel as this computer. Prefer the switch above.
            </p>
          </details>
        )}
      </div>
    </section>
  );
}

/**
 * One setting as a row: its name and a short description on the left, the control on the right (below them with
 * below, for a long field), an error under the description.
 */
function Setting(props: { id: string; label: string; description?: string; error?: string; below?: boolean; children: ReactNode }) {
  return (
    <div className={props.below ? 'setting below' : 'setting'}>
      <div className="grow">
        <label className="setting-label" htmlFor={props.id}>
          {props.label}
        </label>
        {props.description && <div className="setting-description">{props.description}</div>}
        {props.error && <div className="field-error">{props.error}</div>}
      </div>
      <div className="setting-control">{props.children}</div>
    </div>
  );
}
