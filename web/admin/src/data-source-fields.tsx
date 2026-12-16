import { useEffect, useState, type ReactNode } from 'react';

import type { FeatureStatus, LhmFan, NetworkAdapter } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote, SetupSteps } from './components';
import { isDefault, sourceDefaults, type DataSource, type DataSourceId } from './data-sources';
import { adapterChoices, fanChoices, type FormErrors, type SettingsForm } from './settings-form';

export const STATE_LABELS = { available: 'Available', needsSetup: 'Needs setup', unsupported: 'Unsupported' } as const;

/**
 * One setting as a row: its name and a short description on the left, the control on the right (below them with
 * below, for a long field or a narrow place), an error under the description.
 */
export function Setting(props: { id: string; label: string; description?: string; error?: string; below?: boolean; children: ReactNode }) {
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

interface FieldsProps {
  source: DataSource;
  form: SettingsForm;
  update: (change: Partial<SettingsForm>) => void;
  errors: FormErrors;
  /** The CPU temperature's state (GET /api/admin/status), for its source's State row. */
  cpuTemperature?: FeatureStatus;
  /** The CPU fan's state, likewise. */
  cpuFan?: FeatureStatus;
  /** Every control under its name: for the narrow widget panel. */
  compact?: boolean;
}

/**
 * The rows of one data source's settings, the same in Settings → Data sources and in a widget's Source tab; the
 * caller keeps the form and saves it.
 */
export function DataSourceFields(props: FieldsProps) {
  switch (props.source.id) {
    case 'networkCard':
      return <NetworkCardRows {...props} />;
    case 'ping':
      return <PingRows {...props} />;
    case 'cpuTemperature':
      return <CpuTemperatureRows {...props} />;
    case 'cpuFan':
      return <CpuFanRows {...props} />;
  }
}

/** Puts the source's default in the form (saved with the form's Save); off while it is already so. */
function DefaultButton({ id, form, update, title }: { id: DataSourceId; form: SettingsForm; update: FieldsProps['update']; title: string }) {
  return (
    <button type="button" className="ghost" disabled={isDefault(form, id)} title={title} onClick={() => update(sourceDefaults(id))}>
      Default
    </button>
  );
}

/** Which network card net.down and net.up measure: automatic, or one chosen card (listed by the server). */
function NetworkCardRows({ form, update, compact }: FieldsProps) {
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
    <>
      <Setting
        id="networkAdapter"
        label="Network card"
        description="Automatic adds up the physical cards that are connected (Ethernet, Wi-Fi), without virtual ones such as VPN or Hyper-V."
        below={compact}>
        <div className="inline">
          <select id="networkAdapter" className="input" value={form.networkAdapter} onChange={e => update({ networkAdapter: e.target.value })}>
            {adapterChoices(adapters, form.networkAdapter).map(choice => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          <DefaultButton id="networkCard" form={form} update={update} title="Automatic: the connected physical cards added up" />
        </div>
      </Setting>
      {error && <ErrorNote error={error} />}
    </>
  );
}

/** Where net.ping.time pings; "" turns it off. */
function PingRows({ form, update, errors, compact }: FieldsProps) {
  return (
    <Setting
      id="pingHost"
      label="Ping to"
      description="The time to this host and back: 1.1.1.1 (Cloudflare), your router, or a game server. Pings go out only while a device shows them. Empty turns the ping off."
      error={errors.pingHost}
      below={compact}>
      <div className="inline">
        <input
          id="pingHost"
          className="input"
          value={form.pingHost}
          placeholder="Turned off"
          spellCheck={false}
          aria-invalid={errors.pingHost ? true : undefined}
          onChange={e => update({ pingHost: e.target.value })}
        />
        <DefaultButton id="ping" form={form} update={update} title="1.1.1.1 (Cloudflare)" />
      </div>
    </Setting>
  );
}

/** Where cpu.temp and cpu.power come from without administrator rights: LibreHardwareMonitor's web server; and how that goes. */
function CpuTemperatureRows({ form, update, errors, cpuTemperature }: FieldsProps) {
  return (
    <>
      <Setting
        id="dataUrl"
        label="LibreHardwareMonitor data.json"
        description="Where the CPU temperature and power come from without administrator rights. Empty turns it off."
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
          <DefaultButton id="cpuTemperature" form={form} update={update} title="LibreHardwareMonitor's usual address on this computer" />
          <button type="button" className="ghost" onClick={() => update({ dataUrl: '' })}>
            Turn off
          </button>
        </div>
      </Setting>
      {cpuTemperature && <StateRow status={cpuTemperature} ok="The CPU temperature and power are read." />}
    </>
  );
}

/** How often the fans' speeds are read again while their list is shown: they tell which fan follows the CPU. */
const FAN_REFRESH_MS = 3_000;

/**
 * Which motherboard fan cpu.fan reads. Many boards name their fans only "Fan #1" … "Fan #6", so it is never guessed:
 * the user picks it, with each fan's speed now beside it; automatic only takes a fan the app names "CPU".
 */
function CpuFanRows({ form, update, compact, cpuFan }: FieldsProps) {
  const [fans, setFans] = useState<LhmFan[]>([]);
  const [error, setError] = useState<AdminError>();

  useEffect(() => {
    let live = true;
    const load = () =>
      adminFetch<LhmFan[]>('/api/admin/lhm/fans').then(
        list => {
          if (!live) return;
          setFans(list);
          setError(undefined);
        },
        (reason: unknown) => live && reason instanceof AdminError && setError(reason),
      );
    void load();
    const timer = window.setInterval(() => void load(), FAN_REFRESH_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <>
      <Setting
        id="cpuFan"
        label="CPU fan"
        description="The motherboard fan on the CPU cooler, from LibreHardwareMonitor. Make sure it is the CPU's: under load (a game, a build) it speeds up with the CPU temperature, while a case fan barely changes."
        below={compact}>
        <div className="inline">
          <select id="cpuFan" className="input" value={form.cpuFan} onChange={e => update({ cpuFan: e.target.value })}>
            {fanChoices(fans, form.cpuFan).map(choice => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          <DefaultButton id="cpuFan" form={form} update={update} title="Not chosen: only a fan LibreHardwareMonitor names CPU" />
        </div>
      </Setting>
      {fans.length === 0 && !error && (
        <p className="option-note">No fans from LibreHardwareMonitor now: it needs to run with its web server (see CPU temperature and power).</p>
      )}
      {error && <ErrorNote error={error} />}
      {cpuFan && <StateRow status={cpuFan} ok="The CPU fan is read." />}
    </>
  );
}

/** A feature's state under its source's settings: what is wrong, how to set it up, or that it is read. */
function StateRow({ status, ok }: { status: FeatureStatus; ok: string }) {
  return (
    <div className="setting">
      <div className="grow">
        <div className="setting-label">State</div>
        <div className="setting-description">{status.reason ?? ok}</div>
        {status.state === 'needsSetup' && status.steps && (
          <details className="setting-more">
            <summary>How to set it up</summary>
            <SetupSteps steps={status.steps} />
          </details>
        )}
      </div>
      <span className={`badge ${status.state}`}>{STATE_LABELS[status.state]}</span>
    </div>
  );
}
