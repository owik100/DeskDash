import { useEffect, useMemo, useState } from 'react';

import type { AdminSettings, AdminStatus, Encryption, UsbStatus } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ActionIcon, ErrorNote, Loading } from '../components';
import { DataSourceFields, Setting } from '../data-source-fields';
import { DATA_SOURCES, sourceErrors } from '../data-sources';
import { ClaudeFields } from '../claude-fields';
import { ObsFields } from '../obs-fields';
import { TwitchFields } from '../twitch-fields';
import { YouTubeFields } from '../youtube-fields';
import { SETTINGS_ADDRESS, settingsTabOf, type SettingsTab } from '../sections';
import { setLeaveGuard } from '../leave-guard';
import { showSetupAgain } from './StatusPage';
import { useAdmin } from '../use-admin';
import { usbDeviceText } from '../usb-pairing';
import { changesTheAddress, formFrom, isChanged, movesThePanel, obsPortError, toObsChange, toSettings, validate, type ObsDraft, type SettingsForm } from '../settings-form';

export function SettingsPage() {
  const settings = useAdmin<AdminSettings>('/api/admin/settings');
  const status = useAdmin<AdminStatus>('/api/admin/status', 5_000);

  // The last saved state (what the server answered) and the form being edited.
  const [saved, setSaved] = useState<AdminSettings>();
  const [form, setForm] = useState<SettingsForm>();
  // OBS is saved with the rest, to a file of its own: what is typed for it, and how often it was saved.
  const [obs, setObs] = useState<ObsDraft>();
  const [obsSaves, setObsSaves] = useState(0);
  // The YouTube key too: what is typed for it ("": remove the saved one).
  const [youTube, setYouTube] = useState<string>();
  const [youTubeSaves, setYouTubeSaves] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedAt, setSavedAt] = useState<number>();
  const [openError, setOpenError] = useState<AdminError>();
  // The two halves of the page, how the server runs and what decides some of the widgets' data, each with its own
  // address (#/settings/sources from a widget's Source tab), kept without a new history entry as the user switches.
  const [tab, setTab] = useState<SettingsTab>(() => settingsTabOf(window.location.hash));
  const showTab = (next: SettingsTab) => {
    setTab(next);
    window.history.replaceState(window.history.state, '', SETTINGS_ADDRESS[next]);
  };

  const current = saved ?? settings.data;
  const baseline = useMemo(() => (current ? formFrom(current.settings) : undefined), [current]);

  // Fill the form once the answer is in, and again after a save or revert (form set to undefined).
  useEffect(() => {
    if (baseline && !form) setForm(baseline);
  }, [baseline, form]);

  const errors = useMemo(() => (form ? validate(form) : {}), [form]);
  const changed = form && baseline ? isChanged(form, baseline) : false;
  const unsaved = changed || obs !== undefined || youTube !== undefined;
  const obsProblems = obsPortError(obs) ? 1 : 0;
  const problems = Object.keys(errors).length + obsProblems;
  const valid = problems === 0;
  // A marked field on the other tab is out of sight: the save bar names the tab.
  const sourceProblems = Object.keys(sourceErrors(errors, DATA_SOURCES.map(d => d.id))).length + obsProblems;
  const errorsElsewhere = tab === 'server' ? sourceProblems > 0 : problems > sourceProblems;
  const otherTab = tab === 'server' ? 'Data sources' : 'Server';

  // Leaving the page (another page of the panel, Back, reload, closing the tab) with unsaved changes asks first.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const stopGuard = setLeaveGuard(() => window.confirm('Leave the settings? Unsaved changes are lost.'));
    return () => {
      window.removeEventListener('beforeunload', warn);
      stopGuard();
    };
  }, [unsaved]);

  async function save() {
    if (!form || !valid) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      if (changed) {
        const answer = await adminFetch<AdminSettings>('/api/admin/settings', { method: 'PUT', json: toSettings(form) });
        setSaved(answer);
        setForm(undefined);
        // The CPU temperature source may have changed: its state is known after the first read (about a second).
        window.setTimeout(status.reload, 1_500);
      }
      if (obs) {
        // This connects too; whether it went is in the State row of OBS.
        await adminFetch('/api/admin/obs', { method: 'PUT', json: toObsChange(obs) });
        setObs(undefined);
        setObsSaves(n => n + 1);
      }
      if (youTube !== undefined) {
        // Tried with YouTube first: one it refuses stays in the field, with what YouTube said.
        await adminFetch('/api/admin/youtube', { method: 'PUT', json: { key: youTube } });
        setYouTube(undefined);
        setYouTubeSaves(n => n + 1);
      }
      setSavedAt(Date.now());
    } catch (failure) {
      setSaveError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setSaving(false);
    }
  }

  function revert() {
    setForm(undefined);
    setObs(undefined);
    setYouTube(undefined);
    setSaveError(undefined);
  }

  const update = (change: Partial<SettingsForm>) => {
    setSavedAt(undefined);
    setForm(f => (f ? { ...f, ...change } : f));
  };

  const updateObs = (draft: ObsDraft | undefined) => {
    setSavedAt(undefined);
    setObs(draft);
  };

  const updateYouTube = (key: string | undefined) => {
    setSavedAt(undefined);
    setYouTube(key);
  };

  const loadError = settings.error;
  const cpuTemperature = status.data?.features.find(f => f.feature === 'cpuTemperature');
  const cpuFan = status.data?.features.find(f => f.feature === 'cpuFan');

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
            ports.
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
          <p className="strong">Restart the server to apply the new ports.</p>
          <p>
            It listens on ports {current.running.port} (this computer) and {current.running.securePort} (phones); after a
            restart on {current.settings.server.port} and {current.settings.server.securePort}. Restart it with the tray
            icon (right-click → Restart), or stop and start it where you run it. Then the panel is at{' '}
            <span className="mono">http://localhost:{current.settings.server.port}/admin/</span>.
          </p>
        </div>
      )}

      {form && current && (
        <div className="page-tabs" role="tablist" aria-label="Settings">
          {(
            [
              ['server', 'Server'],
              ['sources', 'Data sources'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : undefined} onClick={() => showTab(id)}>
              {label}
            </button>
          ))}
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
          {tab === 'server' && (
            <>
              <section>
                <h2>Server</h2>
                <div className="card setting-rows">
                  {current.running.addressOverride && (
                    <p className="setting-note">
                      The address comes from <span className="mono">--urls</span> or <span className="mono">ASPNETCORE_URLS</span>{' '}
                      (<span className="mono">{current.running.addressOverride}</span>; Visual Studio sets it from
                      launchSettings.json). The ports below apply when the server runs without it.
                    </p>
                  )}
                  <Setting
                    id="securePort"
                    label="Port for devices"
                    description="Phones and tablets connect here, encrypted (HTTPS), over Wi-Fi and a USB cable. Applies after a restart."
                    error={errors.securePort}>
                    <input
                      id="securePort"
                      className="input narrow"
                      inputMode="numeric"
                      value={form.securePort}
                      aria-invalid={errors.securePort ? true : undefined}
                      onChange={e => update({ securePort: e.target.value })}
                    />
                  </Setting>
                  {baseline && changesTheAddress(form, baseline) && (
                    <p className="setting-note warning-text">
                      After the restart connected devices lose the connection: set the new port in the app, and allow it
                      in Windows Firewall (Devices → Pair a device → The phone can't connect?).
                    </p>
                  )}
                  <Setting
                    id="port"
                    label="Port for this computer"
                    description="This panel and the tray, at http://localhost. Closed to the network. Applies after a restart."
                    error={errors.port}>
                    <input
                      id="port"
                      className="input narrow"
                      inputMode="numeric"
                      value={form.port}
                      aria-invalid={errors.port ? true : undefined}
                      onChange={e => update({ port: e.target.value })}
                    />
                  </Setting>
                  {baseline && movesThePanel(form, baseline) && (
                    <p className="setting-note warning-text">
                      After the restart this panel is at <span className="mono">http://localhost:{form.port.trim()}/admin/</span>.
                    </p>
                  )}
                </div>
              </section>

              {status.data && <EncryptionSection encryption={status.data.encryption} onRenewed={status.reload} />}

              {/* The port the server really listens on: Server.SecurePort may differ while --urls sets the addresses. */}
              <UsbSection form={form} update={update} usb={status.data?.usb} port={status.data?.usb.port ?? current.running.port} />

              <section>
                <h2>Browser access</h2>
                <div className="card setting-rows">
                  <div className="setting">
                    <div className="grow">
                      <label className="setting-label" htmlFor="browserEnabled">
                        Dashboard in a web browser
                      </label>
                      <div className="setting-description">
                        Off by default. When on, a browser (for example Safari on iPhone) can pair with the same code in
                        Devices &rarr; Pair a device and show dashboards over HTTPS.
                      </div>
                    </div>
                    <input
                      id="browserEnabled"
                      type="checkbox"
                      className="switch"
                      checked={form.browserEnabled}
                      onChange={e => update({ browserEnabled: e.target.checked })}
                    />
                  </div>
                </div>
              </section>

              <SetupAgainSection />
            </>
          )}

          {tab === 'sources' && (
            <>
              <p className="muted">
                What some of the widgets show: the same settings are in the Source tab of such a widget in the editor.
              </p>
              {DATA_SOURCES.map(source => (
                <section key={source.id}>
                  <h2>{source.name}</h2>
                  <p className="muted small-text">For: {source.usedBy}</p>
                  <div className="card setting-rows">
                    <DataSourceFields source={source} form={form} update={update} errors={errors} cpuTemperature={cpuTemperature} cpuFan={cpuFan} />
                  </div>
                </section>
              ))}
              <section>
                <h2>OBS Studio</h2>
                <p className="muted small-text">OBS 28 or newer on this PC, through the WebSocket server built into it.</p>
                <ObsFields draft={obs} onChange={updateObs} saves={obsSaves} />
              </section>
              <section>
                <h2>YouTube</h2>
                <p className="muted small-text">For: YouTube channel</p>
                <YouTubeFields draft={youTube} onChange={updateYouTube} saves={youTubeSaves} />
              </section>
              <section>
                <h2>Twitch</h2>
                <p className="muted small-text">For: Twitch channel</p>
                <TwitchFields />
              </section>
              <section>
                <h2>Claude Code</h2>
                <p className="muted small-text">
                  When Claude Code asks you something or needs a permission, you can also answer on your phone. Claude Code
                  needs an entry in its own settings for that, which DeskDash adds when you turn this on. Codex and OpenCode
                  work without it. Which devices may answer is set in <a href="#/devices">Devices → Permissions</a>, for all
                  three.
                </p>
                <ClaudeFields />
              </section>
            </>
          )}

          <div className="save-bar">
            {saveError && <ErrorNote error={saveError} />}
            <div className="save-actions">
              <span className="muted">
                {!unsaved
                  ? savedAt
                    ? 'Saved.'
                    : 'No changes.'
                  : valid
                    ? 'Unsaved changes.'
                    : errorsElsewhere
                      ? `Fix the marked fields to save (${otherTab} tab).`
                      : 'Fix the marked fields to save.'}
              </span>
              <button type="button" className="ghost with-icon" disabled={!unsaved || saving} onClick={revert}>
                <ActionIcon name="revert" />
                Revert
              </button>
              <button type="submit" className="primary with-icon" disabled={!unsaved || !valid || saving || (changed && !!current.fileError)}>
                <ActionIcon name="save" />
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
 * The devices' connection: HTTPS with this computer's own certificate, which each device pins when it pairs. The check
 * code is the certificate's for people to read; a new certificate unpairs every device.
 */
function EncryptionSection({ encryption, onRenewed }: { encryption: Encryption; onRenewed: () => void }) {
  const [renewing, setRenewing] = useState(false);
  const [error, setError] = useState<AdminError>();

  async function renew() {
    const ok = window.confirm(
      'Make a new certificate? Every paired device is unpaired at once and has to pair again with a new code.',
    );
    if (!ok) return;
    setRenewing(true);
    setError(undefined);
    try {
      await adminFetch<Encryption>('/api/admin/certificate', { method: 'POST' });
      onRenewed();
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setRenewing(false);
    }
  }

  return (
    <section>
      <h2>Encryption</h2>
      <div className="card setting-rows">
        <div className="setting">
          <div className="grow">
            <div className="setting-label">Certificate</div>
            <div className="setting-description">
              Devices connect encrypted, and only to this computer: pairing gives them this certificate. Check code{' '}
              <span className="mono strong">{encryption.checkCode}</span>, also shown when pairing.
            </div>
          </div>
          <button type="button" className="ghost" disabled={renewing} onClick={() => void renew()}>
            {renewing ? 'Making…' : 'New certificate'}
          </button>
        </div>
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
