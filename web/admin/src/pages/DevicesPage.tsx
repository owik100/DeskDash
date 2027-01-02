import { useEffect, useRef, useState } from 'react';

import { formatManualCode, pairingLink } from '@protocol/pairing-link';

import type { AdminDashboards, AdminDevice, AdminDevices, AdminStatus, ClaudeSettings, PairingCode } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading } from '../components';
import { Setting } from '../data-source-fields';
import { formatAgo } from '../format';
import { QrCode } from '../QrCode';
import { SETTINGS_ADDRESS, deviceInAddress } from '../sections';
import { appText, connectedBy } from '../status-view';
import { useAdmin } from '../use-admin';
import { USB_CHOICE_KEY, pairingAddresses, usbSummary } from '../usb-pairing';

/** Set by the Status page's "Pair a device": Devices opens with the pairing window open. */
export const PAIR_ON_OPEN = 'deskdash.devices.pair';

/** How often the list is read: often while a phone is pairing, so the window closes as soon as it has. */
const REFRESH_MS = 5_000;
const PAIRING_REFRESH_MS = 1_500;

const BROWSER_WARNING =
  "Let this browser open apps, press keyboard shortcuts and control OBS on this PC?\n\nA browser is protected less than the DeskDash app: it doesn't check this PC's certificate by itself, and anyone who uses it can open the apps and press the shortcuts you added, and start a stream.";

const MOUSE_WARNING =
  "Let this browser move the mouse of this PC and click?\n\nAnyone who uses it can then click anything on the screen here. A browser is protected less than the DeskDash app.";

const CLAUDE_WARNING =
  "Let this browser answer Claude Code, Codex and OpenCode on this PC?\n\nIt sees their questions, which say what you work on, and they go on with its answers. A browser is protected less than the DeskDash app.";

const APPROVE_WARNING =
  "Let this browser allow what Claude Code, Codex and OpenCode want to do on this PC?\n\nAnyone who uses it can then have them run a command or change files here. A browser is protected less than the DeskDash app.";

function asAdminError(failure: unknown): AdminError {
  return failure instanceof AdminError ? failure : new AdminError(String(failure), 0);
}

export function DevicesPage() {
  const [pairing, setPairing] = useState(false);
  const { data, error, loading, reload } = useAdmin<AdminDevices>('/api/admin/devices', pairing ? PAIRING_REFRESH_MS : REFRESH_MS);
  const dashboards = useAdmin<AdminDashboards>('/api/admin/dashboards').data?.dashboards ?? [];
  /** The device whose permissions are open. */
  const [open, setOpen] = useState<string>();
  const [actionError, setActionError] = useState<AdminError>();
  const [paired, setPaired] = useState<AdminDevice>();

  // Come from a device's row on the Status page: that one comes into view and lights up for a moment.
  const [target] = useState(() => deviceInAddress(window.location.hash));
  const targetRow = useRef<HTMLDivElement>(null);
  const listed = data !== undefined;
  useEffect(() => {
    if (listed) targetRow.current?.scrollIntoView({ block: 'nearest' });
  }, [listed]);

  // Ids known when the window opened: a new one in the list is the device that just paired.
  const knownIds = useRef<Set<string>>(new Set());
  function startPairing() {
    knownIds.current = new Set(data?.devices.map(d => d.id));
    setPaired(undefined);
    setPairing(true);
  }

  // Asked for on the Status page: opened once the list is in (the devices known before pairing).
  useEffect(() => {
    if (!data || data.fileError || sessionStorage.getItem(PAIR_ON_OPEN) !== '1') return;
    sessionStorage.removeItem(PAIR_ON_OPEN);
    startPairing();
    // startPairing is a plain function of this render; the list is what this waits for.
  }, [data]);

  useEffect(() => {
    if (!pairing || !data) return;
    const added = data.devices.find(d => !knownIds.current.has(d.id));
    if (added) {
      setPaired(added);
      setPairing(false);
    }
  }, [pairing, data]);

  async function change(device: AdminDevice, name: string, dashboardId: string | undefined, allowed: Allowed = {}) {
    setActionError(undefined);
    try {
      await adminFetch(`/api/admin/devices/${encodeURIComponent(device.id)}`, { method: 'PUT', json: { name, dashboardId: dashboardId ?? null, ...allowed } });
    } catch (failure) {
      setActionError(asAdminError(failure));
    }
    reload();
  }

  async function unpair(device: AdminDevice) {
    if (!window.confirm(`Unpair "${device.name}"? It stops getting data at once and has to pair again to come back.`)) return;
    setActionError(undefined);
    try {
      await adminFetch(`/api/admin/devices/${encodeURIComponent(device.id)}`, { method: 'DELETE' });
    } catch (failure) {
      setActionError(asAdminError(failure));
    }
    reload();
  }

  return (
    <>
      <header className="page-head with-actions">
        <div className="grow">
          <h1>Devices</h1>
        </div>
        {data && !data.fileError && (
          <button type="button" className="primary action-button" onClick={startPairing}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Pair a device
          </button>
        )}
      </header>
      {error && <ErrorNote error={error} />}
      {actionError && <ErrorNote error={actionError} />}
      {loading && !data && !error && <Loading />}
      {data?.fileError && (
        <div className="error-note" role="alert">
          <p className="strong">{data.fileError}</p>
          <p className="muted">No device is paired until the file is fixed or deleted and the server restarted.</p>
        </div>
      )}
      {paired && (
        <div className="notice success-note" role="status">
          <span>
            <span className="strong">{paired.name}</span> is paired.
          </span>
        </div>
      )}
      {pairing && <PairingDialog onClose={() => setPairing(false)} />}
      {data && (
        <section className="card rows-card">
          {data.devices.length === 0 ? (
            <p className="muted">No device is paired yet. Pair a device adds one.</p>
          ) : (
            data.devices.map(device => (
              <div
                className={device.id === target ? 'list-row device-row arrived' : 'list-row device-row'}
                key={device.id}
                ref={device.id === target ? targetRow : undefined}>
                <span className={device.connected ? 'state-dot on' : 'state-dot'} aria-hidden />
                <div className="grow">
                  <NameField device={device} onSave={name => void change(device, name, device.dashboardId)} />
                  <div className="muted small-text" title={device.address ? `From ${device.address}` : undefined}>
                    {device.kind === 'browser' ? 'Browser · ' : ''}
                    {device.connected
                      ? ['Connected', connectedBy(device.address), appText(device.app, device.protocol)].filter(Boolean).join(' · ')
                      : 'Not connected'}
                    <span title={new Date(device.pairedAt).toLocaleString()}> · paired {formatAgo(device.pairedAt)}</span>
                  </div>
                </div>
                <label className="row-field">
                  <span className="muted small-text">Shows</span>
                  <select
                    className="input"
                    value={device.dashboardId ?? ''}
                    onChange={event => void change(device, device.name, event.target.value || undefined)}>
                    <option value="">Chosen on the device</option>
                    {dashboards.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                    {device.dashboardId && !dashboards.some(d => d.id === device.dashboardId) && (
                      <option value={device.dashboardId}>{device.dashboardId} (missing)</option>
                    )}
                  </select>
                </label>
                <button type="button" className="ghost" aria-expanded={open === device.id} onClick={() => setOpen(open === device.id ? undefined : device.id)}>
                  Permissions
                </button>
                <button type="button" className="danger" onClick={() => void unpair(device)}>
                  Unpair
                </button>
                {open === device.id && <Permissions device={device} onChange={allowed => void change(device, device.name, device.dashboardId, allowed)} />}
              </div>
            ))
          )}
        </section>
      )}
    </>
  );
}

type Allowed = Partial<Pick<AdminDevice, 'strongActions' | 'controlsMouse' | 'answersAgents' | 'approvesAgents'>>;

/** What the device may do on this PC besides showing data, sound and media: a switch for each, under its row. */
function Permissions({ device, onChange }: { device: AdminDevice; onChange: (allowed: Allowed) => void }) {
  const claude = useAdmin<ClaudeSettings>('/api/admin/claude').data;
  const claudeOff = claude !== undefined && claude.state !== 'on';
  // A browser is protected less than the app: turning something on for one is asked about first.
  const turn = (allowed: Allowed, warning: string) => {
    if (!Object.values(allowed).includes(true) || device.kind !== 'browser' || window.confirm(warning)) onChange(allowed);
  };
  return (
    <div className="device-permissions" role="group" aria-label={`Permissions of ${device.name}`}>
      <Setting id={`${device.id}-apps`} label="Apps, shortcuts and OBS" description="Open the apps and press the keyboard shortcuts you added in the editor, and start and stop recording and streaming in OBS.">
        <input
          id={`${device.id}-apps`}
          type="checkbox"
          className="switch"
          checked={device.strongActions}
          onChange={event => turn({ strongActions: event.target.checked }, BROWSER_WARNING)}
        />
      </Setting>
      <Setting id={`${device.id}-mouse`} label="Mouse" description="Move the pointer, click and scroll with the Touchpad widget. It can then click anything on the screen of this PC.">
        <input
          id={`${device.id}-mouse`}
          type="checkbox"
          className="switch"
          checked={device.controlsMouse}
          onChange={event => turn({ controlsMouse: event.target.checked }, MOUSE_WARNING)}
        />
      </Setting>
      <Setting id={`${device.id}-claude`} label="AI questions" description="See the questions of Claude Code, Codex and OpenCode and answer them.">
        {claudeOff && (
          <a className="small-text" href={SETTINGS_ADDRESS.sources}>
            Claude Code is off in Settings
          </a>
        )}
        <input
          id={`${device.id}-claude`}
          type="checkbox"
          className="switch"
          checked={device.answersAgents}
          onChange={event => turn({ answersAgents: event.target.checked }, CLAUDE_WARNING)}
        />
      </Setting>
      <Setting id={`${device.id}-approve`} label="AI permissions" description="See what they want to do, such as run a command or change files, and allow or deny it.">
        <input
          id={`${device.id}-approve`}
          type="checkbox"
          className="switch"
          checked={device.approvesAgents}
          onChange={event => turn({ approvesAgents: event.target.checked }, APPROVE_WARNING)}
        />
      </Setting>
    </div>
  );
}

/** The device's name, saved when the field loses focus or on Enter; Escape puts the old name back. */
function NameField({ device, onSave }: { device: AdminDevice; onSave: (name: string) => void }) {
  const [text, setText] = useState(device.name);
  useEffect(() => setText(device.name), [device.name]);

  function save() {
    const name = text.trim();
    if (name === '' || name === device.name) setText(device.name);
    else onSave(name);
  }

  return (
    <input
      className="name-input"
      aria-label="Device name"
      title="Click to rename"
      value={text}
      maxLength={64}
      onChange={event => setText(event.target.value)}
      onBlur={save}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          setText(device.name);
          event.currentTarget.blur();
        }
      }}
    />
  );
}


/** The Windows firewall rule that lets phones reach the server's port; netsh works in cmd and PowerShell. */
function firewallCommand(port: string): string {
  return `netsh advfirewall firewall add rule name="DeskDash" dir=in action=allow protocol=TCP localport=${port} profile=private`;
}

/** What to check when the phone can't reach the computer: the network, then the firewall rule (once, as admin). */
function ConnectHelp({ address }: { address: string }) {
  const url = new URL(address);
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const command = firewallCommand(port);
  const [copied, setCopied] = useState(false);

  return (
    <details className="connect-help">
      <summary>The phone can't connect?</summary>
      <ol className="setup-steps">
        <li>The phone and this computer must be on the same network (not a guest network).</li>
        <li>
          In the phone's browser open <span className="mono">{address}/app</span>. If it warns about the connection's
          certificate, or a DeskDash page opens, the network is fine: close it and scan the code in the app. (The warning
          is expected: the app checks this computer's own certificate, the browser doesn't know it.)
        </li>
        <li>
          If it doesn't open, Windows Firewall blocks the port. Allow it once: open a terminal as administrator and run
          <div className="command">
            <code className="mono">{command}</code>
            <button
              type="button"
              className="ghost"
              onClick={() =>
                void navigator.clipboard.writeText(command).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </li>
        <li>
          The rule is for private networks: in Windows Settings → Network &amp; internet → Wi-Fi or Ethernet, set this
          network's profile type to Private.
        </li>
      </ol>
    </details>
  );
}

/** How often the cable's state is read while the pairing window waits for it. */
const USB_REFRESH_MS = 1500;

/**
 * The cable while the pairing window is open over USB: turns the server's USB setup on if it is off (it stays on, so
 * the device keeps connecting through the cable; Settings → Phones on USB turns it off), then says what is missing
 * until the device is ready.
 */
function UsbReadiness() {
  const { data } = useAdmin<AdminStatus>('/api/admin/status', USB_REFRESH_MS);
  const [error, setError] = useState<AdminError>();
  const requested = useRef(false);
  const usb = data?.usb;

  useEffect(() => {
    if (!usb || usb.state !== 'off' || requested.current) return;
    requested.current = true;
    adminFetch('/api/admin/settings', { method: 'PUT', json: { usb: { autoForward: true } } }).catch((failure: unknown) =>
      setError(asAdminError(failure)),
    );
  }, [usb]);

  if (error) return <ErrorNote error={error} />;
  const summary = usbSummary(usb);
  const badge = summary.tone === 'ready' ? 'available' : summary.tone === 'problem' ? 'needsSetup' : 'unsupported';
  return (
    <p className="row-line status-line usb-readiness" role="status">
      <span>
        {summary.text}{' '}
        {summary.link && (
          <a href={summary.link.href} target="_blank" rel="noreferrer">
            {summary.link.label}
          </a>
        )}
      </span>
      <span className={`badge ${badge}`}>{summary.tone === 'ready' ? 'Ready' : summary.tone === 'problem' ? 'Needs you' : 'Waiting'}</span>
    </p>
  );
}

/**
 * The pairing window: a new one-time code as a QR code and as digits, valid for 5 minutes, for the app or (when
 * Browser access is on) a browser. Closing the window cancels the code on the server; the page closes it when the
 * new device shows up in the list. "I'm connecting with a USB cable" puts the cable's address in the code instead of
 * the network ones and sets the cable up.
 */
function PairingDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState<PairingCode>();
  const [error, setError] = useState<AdminError>();
  const [now, setNow] = useState(Date.now());
  const [version, setVersion] = useState(0);
  const [overUsb, setOverUsb] = useState(() => localStorage.getItem(USB_CHOICE_KEY) === '1');

  function chooseUsb(on: boolean) {
    setOverUsb(on);
    localStorage.setItem(USB_CHOICE_KEY, on ? '1' : '0');
  }

  useEffect(() => {
    // Effects run twice in development (StrictMode): a window that is already open can't open again.
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  /** Closed with the button or Escape: the code is cancelled. (When the device paired, the code is already used.) */
  function closed() {
    void adminFetch('/api/admin/pairing', { method: 'DELETE' }).catch(() => {});
    onClose();
  }

  useEffect(() => {
    let current = true;
    setCode(undefined);
    setError(undefined);
    adminFetch<PairingCode>('/api/admin/pairing', { method: 'POST' })
      .then(answer => {
        if (current) setCode(answer);
      })
      .catch((failure: unknown) => {
        if (current) setError(asAdminError(failure));
      });
    return () => {
      current = false;
    };
  }, [version]);

  // Ticks just after each whole second left, not every 1000 ms from whenever the window opened: a timer that runs
  // near the change of a second shows one number twice and then jumps by two when the browser is a few ms late.
  useEffect(() => {
    if (!code) return;
    const end = Date.parse(code.expiresAt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      const rest = end - at;
      if (rest > 0) timer = setTimeout(tick, (rest % 1000 || 1000) + 20);
    };
    tick();
    return () => clearTimeout(timer);
  }, [code]);

  const secondsLeft = code ? Math.max(0, Math.ceil((Date.parse(code.expiresAt) - now) / 1000)) : 0;
  const expired = code !== undefined && secondsLeft === 0;
  const addresses = code ? pairingAddresses(code, overUsb) : [];
  const link =
    code && addresses.length > 0
      ? pairingLink(
          { code: code.code, fingerprint: code.fingerprint, devPort: code.devPort, browser: code.browserEnabled },
          addresses,
        )
      : null;

  return (
    <dialog ref={dialog} className="dialog pairing" onClose={closed} aria-labelledby="pairing-title">
      <h2 id="pairing-title">Pair a device</h2>
      {error && <ErrorNote error={error} />}
      {code && (
        <div className="pairing-body">
          <div className="pairing-qr">
            <div className={expired ? 'qr-box expired' : 'qr-box'}>
              {link ? <QrCode text={link} label="Pairing QR code" /> : <p className="muted">No QR code: phones can't reach this server.</p>}
            </div>
            <p className={expired ? 'warning-text qr-caption' : 'muted qr-caption'}>
              {expired
                ? 'The code expired.'
                : `Works once, for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')} more.`}
            </p>
          </div>
          <div className="pairing-text">
            <p>
              In the DeskDash app, tap Scan pairing code and scan this code (the phone's camera works too: it opens a
              page that opens the app), or choose Enter the code by hand and type:
            </p>
            <p className="pairing-code" aria-label="Pairing code">
              {formatManualCode(code.manualCode)}
            </p>
            <p className="muted">
              Check code: <span className="mono strong">{code.checkCode}</span> - the app shows the same in its settings
              once paired.
            </p>
            {!overUsb && code.addresses.length === 0 && (
              <p className="warning-text">
                The server listens on this computer only (--urls or ASPNETCORE_URLS), so devices can&apos;t connect over
                the network. A USB cable still works.
              </p>
            )}
            {code.browserEnabled && (
              <p className="muted">
                In a browser:{' '}
                {code.addresses.length > 0 ? (
                  <>
                    open{' '}
                    <a href={`${code.addresses[0]}/app`} target="_blank" rel="noreferrer">
                      {code.addresses[0]}/app
                    </a>{' '}
                    and enter this code, or scan the code with the camera.
                  </>
                ) : (
                  'scan the code with the camera.'
                )}{' '}
                The browser warns about the certificate, because this computer made its own: its SHA-256 fingerprint
                starts with the check code above.
              </p>
            )}
          </div>
        </div>
      )}
      {code && (
        <label className="check usb-choice">
          <input type="checkbox" checked={overUsb} onChange={e => chooseUsb(e.target.checked)} />
          <span>
            I&apos;m connecting with a USB cable (Android)
            <span className="muted small block">Works without Wi-Fi. The device needs USB debugging on (Developer options).</span>
          </span>
        </label>
      )}
      {code && overUsb && <UsbReadiness />}
      {code && !overUsb && code.addresses.length > 0 && <ConnectHelp address={code.addresses[0]} />}
      <div className="save-actions">
        <button type="button" className="ghost" onClick={() => setVersion(v => v + 1)}>
          New code
        </button>
        <button type="button" className="primary" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
