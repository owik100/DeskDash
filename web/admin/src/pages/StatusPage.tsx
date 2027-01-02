import { useCallback, useState, useSyncExternalStore } from 'react';

import type { HistoryPoint } from '@protocol/client';
import type { PaletteName } from '@theme';
import { edition } from '@edition';

import type { AdminDashboards, AdminDevices, AdminStatus, DashboardProblem, FeatureStatus } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading, SetupSteps } from '../components';
import { desk, useDashboardsChanged } from '../desk';
import { useCatalog, useLiveValue } from '../editor/live';
import { formatDuration } from '../format';
import { QrCode } from '../QrCode';
import { SETTINGS_ADDRESS, deviceAddress } from '../sections';
import { DOWNLOAD_URL, appText, connectedBy, currentStep, memoryText, protocolText, setupSteps, sparkline, type SetupStep } from '../status-view';
import { useAdmin } from '../use-admin';
import { PAIR_ON_OPEN } from './DevicesPage';
import { editDashboard } from './EditorPage';

/**
 * Kept in this browser: the user chose to skip the first setup, or its CPU temperature step, or said the app is
 * installed; or asked for the setup again in Settings, so it shows even when every step is done (until closed).
 */
const SETUP_SKIPPED = 'deskdash.setup.skipped';
const CPU_TEMPERATURE_SKIPPED = 'deskdash.setup.cpuTemperatureSkipped';
const APP_INSTALLED = 'deskdash.setup.appInstalled';
const SETUP_ASKED = 'deskdash.setup.asked';

/** Settings → Show the setup again: the Status page shows its steps, also when they are all done. */
export function showSetupAgain(): void {
  localStorage.removeItem(SETUP_SKIPPED);
  localStorage.removeItem(CPU_TEMPERATURE_SKIPPED);
  localStorage.removeItem(APP_INSTALLED);
  localStorage.setItem(SETUP_ASKED, '1');
}

function asAdminError(failure: unknown): AdminError {
  return failure instanceof AdminError ? failure : new AdminError(String(failure), 0);
}

/** Opens Devices with its pairing window open. */
function pairDevice() {
  sessionStorage.setItem(PAIR_ON_OPEN, '1');
  window.location.hash = '#/devices';
}

/** The simulation's way to the editor; none in the panel the server ships. */
const EditorCallout = edition.simulation?.EditorCallout;

export function StatusPage() {
  const status = useAdmin<AdminStatus>('/api/admin/status', 5_000);
  const devices = useAdmin<AdminDevices>('/api/admin/devices', 5_000);
  const dashboardList = useAdmin<AdminDashboards>('/api/admin/dashboards');
  useDashboardsChanged(dashboardList.reload);
  const dashboards = dashboardList.data?.dashboards ?? [];
  const data = status.data;
  const cpuTemperature = data?.features.find(f => f.feature === 'cpuTemperature');

  return (
    <>
      <header className="page-head">
        <h1>Status</h1>
      </header>
      {EditorCallout && <EditorCallout />}
      {status.error && <ErrorNote error={status.error} />}
      {status.loading && !data && !status.error && <Loading />}
      {data && data.dashboards.problems.length > 0 && <SkippedFiles problems={data.dashboards.problems} />}
      {data && devices.data && <GettingStarted pairedDevices={devices.data.devices.length} cpuTemperature={cpuTemperature} />}
      {data && (
        <>
          <LiveMeters cpuTemperature={cpuTemperature} />

          <div className="status-pair">
            <section>
              <div className="section-head">
                <h2>Devices</h2>
                <button type="button" className="link" onClick={pairDevice}>
                  Pair a device
                </button>
              </div>
              <div className="card rows-card">
                {!devices.data || devices.data.devices.length === 0 ? (
                  <p className="muted">No device yet. It shows up here once it&apos;s paired.</p>
                ) : (
                  devices.data.devices.map(device => {
                    const connection = data.devices.find(c => c.deviceId === device.id);
                    // Only a dashboard set in Devices: without one the device shows its own choice, which the server doesn't know.
                    const shows = connection ? device.dashboardId : undefined;
                    const shown = dashboards.find(d => d.id === shows);
                    const how = connection
                      ? [connectedBy(connection.address) ?? 'Connected', appText(connection.app, connection.protocol)].filter(Boolean).join(' · ')
                      : 'Not connected';
                    return (
                      <div className="status-row open-row" key={device.id} title={connection?.address ? `From ${connection.address}` : undefined}>
                        <span className={connection ? 'state-dot on' : 'state-dot'} aria-hidden />
                        <div className="grow">
                          <a className="row-open" href={deviceAddress(device.id)}>
                            {device.name}
                          </a>
                          <div className="muted small-text ellipsis">
                            {how}
                            {shows && ' · shows '}
                            {shown ? (
                              <button type="button" className="link" title="Open it in the editor" onClick={() => editDashboard(shown.id)}>
                                {shown.name}
                              </button>
                            ) : (
                              shows
                            )}
                          </div>
                        </div>
                        {connection && (
                          <span className="muted small-text" title="Connected for">
                            {formatDuration((Date.now() - Date.parse(connection.connectedAt)) / 1000)}
                          </span>
                        )}
                        <RowArrow />
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <ServerCard status={data} />
          </div>
        </>
      )}
    </>
  );
}

/** At the right of a row that opens something. */
function RowArrow() {
  return (
    <span className="faint" aria-hidden>
      ›
    </span>
  );
}

/** First on the page, as something needs a look: a file the server skipped isn't shown on any device. */
function SkippedFiles({ problems }: { problems: DashboardProblem[] }) {
  return (
    <section className="card problems">
      <a href="#/dashboards">{problems.length === 1 ? '1 dashboard file is skipped' : `${problems.length} dashboard files are skipped`}</a>{' '}
      because of problems.
    </section>
  );
}

const STEP_TEXT: Record<SetupStep['id'], string> = {
  server: 'The server is running',
  install: 'Install DeskDash on your phone or tablet',
  pair: 'Pair it',
  cpuTemperature: 'CPU temperature',
};

/**
 * The first setup: steps that tick themselves from the server's state. Gone once all are done; Skip setup hides it in
 * this browser (Settings shows it again).
 */
function GettingStarted({ pairedDevices, cpuTemperature }: { pairedDevices: number; cpuTemperature: FeatureStatus | undefined }) {
  const [skipped, setSkipped] = useState(() => localStorage.getItem(SETUP_SKIPPED) === '1');
  const [asked, setAsked] = useState(() => localStorage.getItem(SETUP_ASKED) === '1');
  const [justSkipped, setJustSkipped] = useState(false);
  const [cpuSkipped, setCpuSkipped] = useState(() => localStorage.getItem(CPU_TEMPERATURE_SKIPPED) === '1');
  const [appInstalled, setAppInstalled] = useState(() => localStorage.getItem(APP_INSTALLED) === '1');
  const [cpuHelp, setCpuHelp] = useState(false);

  const steps = setupSteps({ pairedDevices, cpuTemperature: cpuTemperature?.state, cpuTemperatureSkipped: cpuSkipped, appInstalled });
  const current = currentStep(steps);
  if (!current && !asked) return null;

  if (skipped) {
    if (!justSkipped) return null;
    return (
      <div className="card setup-skipped">
        <span className="muted">Setup skipped. You can show it again in Settings.</span>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            localStorage.removeItem(SETUP_SKIPPED);
            setSkipped(false);
            setJustSkipped(false);
          }}>
          Show it again
        </button>
      </div>
    );
  }

  const done = steps.filter(step => step.done).length;

  return (
    <section className="card setup" aria-labelledby="setup-title">
      <div className="setup-top">
        <div className="grow">
          <h2 id="setup-title">{current ? 'Set up your first device' : 'All set'}</h2>
          <p className="muted small-text">{current ? 'Each step ticks itself once it\'s done.' : 'Every step is done. Pair more devices in Devices.'}</p>
          <div className="progress">
            <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
              <i style={{ width: `${(done / steps.length) * 100}%` }} />
            </div>
            <span className="muted small-text">
              {done} of {steps.length} done
            </span>
          </div>
        </div>
        {current ? (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              localStorage.setItem(SETUP_SKIPPED, '1');
              localStorage.removeItem(SETUP_ASKED);
              setSkipped(true);
              setAsked(false);
              setJustSkipped(true);
            }}>
            Skip setup
          </button>
        ) : (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              localStorage.removeItem(SETUP_ASKED);
              setAsked(false);
            }}>
            Close
          </button>
        )}
      </div>

      {steps.map((step, i) => (
        <div key={step.id} className={`setup-step${step.done ? ' done' : ''}${step === current ? ' current' : ''}`}>
          <span className="tick" aria-hidden>
            {step.done ? '✓' : i + 1}
          </span>
          <div className="grow">
            <div className="setup-step-title">
              {STEP_TEXT[step.id]}
              {step.optional && <span className="faint"> · optional</span>}
              {step.done && <span className="visually-hidden"> (done)</span>}
            </div>
            {!step.done && step.id === 'install' && (
              <div className="install">
                <QrCode text={DOWNLOAD_URL} size={104} label="QR code: download DeskDash for Android" />
                <div>
                  <p className="muted small-text">
                    Scan it with the device&apos;s camera and download the .apk file of the newest release, then open it
                    to install. Android asks once to allow installs from the browser.
                  </p>
                  <a className="mono" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
                    {DOWNLOAD_URL.replace('https://', '').replace(/\?.*$/, '')}
                  </a>
                </div>
              </div>
            )}
            {!step.done && step.id === 'pair' && (
              <p className="muted small-text">In the app choose Scan pairing code; the code shows in the pairing window.</p>
            )}
            {!step.done && step.id === 'cpuTemperature' && (
              <>
                <p className="muted small-text">
                  Windows gives it only to programs with administrator rights: LibreHardwareMonitor reads it and passes it
                  on, so DeskDash runs without them.
                </p>
                {cpuHelp && cpuTemperature?.steps && <SetupSteps steps={cpuTemperature.steps} />}
              </>
            )}
          </div>
          {!step.done && step.id === 'install' && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                localStorage.setItem(APP_INSTALLED, '1');
                setAppInstalled(true);
              }}>
              OK, app installed
            </button>
          )}
          {!step.done && step.id === 'pair' && (
            <button type="button" className="primary" onClick={pairDevice}>
              Pair a device
            </button>
          )}
          {!step.done && step.id === 'cpuTemperature' && (
            <div className="inline">
              <button type="button" className="ghost" aria-expanded={cpuHelp} onClick={() => setCpuHelp(open => !open)}>
                {cpuHelp ? 'Hide the steps' : 'How to set it up'}
              </button>
              <button
                type="button"
                className="ghost quiet"
                onClick={() => {
                  localStorage.setItem(CPU_TEMPERATURE_SKIPPED, '1');
                  setCpuSkipped(true);
                }}>
                Skip
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

interface MeterSpec {
  key: string;
  label: string;
  unit: '%' | '°C';
  color: PaletteName;
  /** A bar instead of a chart: a setting, not a reading that moves. */
  bar?: boolean;
}

const METERS: MeterSpec[] = [
  { key: 'cpu.usage', label: 'CPU', unit: '%', color: 'iris' },
  { key: 'cpu.temp', label: 'CPU temp', unit: '°C', color: 'orchid' },
  { key: 'ram.usage', label: 'Memory', unit: '%', color: 'violet' },
  { key: 'gpu.0.usage', label: 'GPU', unit: '%', color: 'jade' },
  { key: 'gpu.0.temp', label: 'GPU temp', unit: '°C', color: 'orchid' },
  { key: 'audio.volume', label: 'Volume', unit: '%', color: 'sky', bar: true },
];

/** What the devices get, live, through the panel's own connection (the editor's preview uses the same). */
function LiveMeters({ cpuTemperature }: { cpuTemperature: FeatureStatus | undefined }) {
  const { catalog } = useCatalog();
  // A computer without a graphics card has no gpu.0 keys: no empty meter for it.
  const shown = METERS.filter(m => !catalog || catalog.keys.some(k => k.key === m.key));
  const ramUsed = useLiveValue('ram.used')?.v;
  const ramTotal = useLiveValue('ram.total')?.v;
  const gpuName = useLiveValue('gpu.0.name')?.v;
  const audioDevice = useLiveValue('audio.device.name')?.v;
  const muted = useLiveValue('audio.muted')?.v === true;

  const subOf = (key: string): string | undefined => {
    switch (key) {
      case 'cpu.usage':
        return 'all cores';
      case 'ram.usage':
        return memoryText(ramUsed, ramTotal);
      case 'gpu.0.usage':
      case 'gpu.0.temp':
        return typeof gpuName === 'string' ? gpuName.replace(/^(NVIDIA|AMD|Intel\(R\)) (GeForce |Radeon )?/, '') : undefined;
      case 'audio.volume':
        return [muted ? 'Muted' : undefined, typeof audioDevice === 'string' ? audioDevice : undefined].filter(Boolean).join(' · ') || undefined;
      default:
        return undefined;
    }
  };

  return (
    <section>
      <h2>{edition.liveHeading ?? 'This PC now'}</h2>
      <div className="card meters" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
        {shown.map(meter => (
          <Meter
            key={meter.key}
            spec={meter}
            sub={subOf(meter.key)}
            needsSetup={meter.key === 'cpu.temp' && cpuTemperature?.state === 'needsSetup'}
          />
        ))}
      </div>
    </section>
  );
}

/** The readings of a number key from the last minute, as the phone's charts get them. */
function useHistory(key: string): readonly HistoryPoint[] {
  const subscribe = useCallback((changed: () => void) => desk.watch(key, changed), [key]);
  return useSyncExternalStore(subscribe, () => desk.history(key));
}

function Meter({ spec, sub, needsSetup }: { spec: MeterSpec; sub: string | undefined; needsSetup: boolean }) {
  const value = useLiveValue(spec.key);
  const history = useHistory(spec.key);
  const number = typeof value?.v === 'number' ? value.v : undefined;
  const color = `var(--${spec.color})`;
  const line = spec.bar ? '' : sparkline(history.map(p => p.v), 200, 30, spec.unit === '%' ? 20 : 10);

  return (
    <div className={number === undefined || value?.stale ? 'meter quiet' : 'meter'}>
      <div className="meter-label">
        <i style={{ background: color }} />
        {spec.label}
      </div>
      <div className="meter-value">
        {number === undefined ? '—' : Math.round(number)}
        {number !== undefined && <small>{spec.unit}</small>}
      </div>
      <div className="meter-sub">
        {needsSetup && number === undefined ? (
          <a href={SETTINGS_ADDRESS.sources}>Needs setup</a>
        ) : value && value.v === null ? (
          'Not available here'
        ) : value?.stale ? (
          'Not updating'
        ) : (
          // A no-break space: a plain one collapses, and the row (with the chart under it) would sit a line higher.
          (sub ?? '\u00a0')
        )}
      </div>
      <svg viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden>
        {spec.bar ? (
          number !== undefined && (
            <>
              <rect y="22" width="200" height="4" rx="2" fill="var(--track)" />
              <rect y="22" width={Math.max(0, Math.min(100, number)) * 2} height="4" rx="2" fill={color} />
            </>
          )
        ) : (
          line.includes(' ') && (
            <>
              <polygon points={`0,30 ${line} 200,30`} fill={color} className="meter-area" />
              <polyline points={line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </>
          )
        )}
      </svg>
    </div>
  );
}

function ServerCard({ status }: { status: AdminStatus }) {
  const [openError, setOpenError] = useState<AdminError>();

  async function openFolder() {
    setOpenError(undefined);
    try {
      await adminFetch('/api/admin/data-folder/open', { method: 'POST' });
    } catch (failure) {
      setOpenError(asAdminError(failure));
    }
  }

  return (
    <section>
      <div className="section-head">
        <h2>Server</h2>
        <span className="muted small-text">
          DeskDash {status.version} · {protocolText(status.minProtocol, status.protocol)}
        </span>
      </div>
      <div className="card rows-card">
        <div className="status-row">
          <div className="grow">
            <div className="muted small-text">Running for</div>
            <div>{formatDuration(status.uptimeSeconds)}</div>
          </div>
          {status.elevated && <span className="muted small-text">as administrator</span>}
        </div>
        <div className="status-row">
          <div className="grow">
            <div className="muted small-text">Devices connect at</div>
            {status.network.length > 0 ? (
              <div className="mono">{status.network.join(', ')}</div>
            ) : (
              <div className="muted small-text">Nowhere: this computer has no network connection, or the server listens on this computer only.</div>
            )}
          </div>
        </div>
        <div className="status-row">
          <div className="grow">
            <div className="muted small-text">Data folder</div>
            <div className="mono ellipsis" title={status.dataFolder}>
              {status.dataFolder}
            </div>
          </div>
          <button type="button" className="ghost" onClick={() => void openFolder()}>
            Open
          </button>
        </div>
        {openError && <ErrorNote error={openError} />}
      </div>
    </section>
  );
}
