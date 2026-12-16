import { useEffect, useState, type ReactNode } from 'react';

import type { FeatureStatus, NetworkAdapter } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote, SetupSteps } from './components';
import { isDefault, sourceDefaults, type DataSource, type DataSourceId } from './data-sources';
import { adapterChoices, type FormErrors, type SettingsForm } from './settings-form';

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
      {cpuTemperature && (
        <div className="setting">
          <div className="grow">
            <div className="setting-label">State</div>
            <div className="setting-description">{cpuTemperature.reason ?? 'The CPU temperature and power are read.'}</div>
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
    </>
  );
}
