/**
 * The settings that decide what some data shows, rather than how the server runs: the network card the speeds are
 * measured on, where the ping goes, where the CPU temperature comes from, which fan is the CPU's. One list for Settings → Data sources and for
 * the Source tab of a widget showing that data (worked out from its data, whatever its kind). A new setting of this
 * sort goes here and in data-source-fields.tsx, and shows in both places. Tested in data-sources.test.ts.
 */
import { DEFAULT_LHM_URL, type FormErrors, type SettingsForm } from './settings-form.ts';

export type DataSourceId = 'networkCard' | 'ping' | 'cpuTemperature' | 'cpuFan';

export interface DataSource {
  id: DataSourceId;
  name: string;
  /** Which data it decides, for the user: "Download and upload speed". */
  usedBy: string;
  /** The data keys it decides. */
  keys: RegExp;
}

export const DATA_SOURCES: readonly DataSource[] = [
  { id: 'networkCard', name: 'Network card', usedBy: 'Download and upload speed, and the card they are measured on.', keys: /^net\.(down|up|adapter)$/ },
  { id: 'ping', name: 'Ping', usedBy: 'Ping time, lost pings and the host pinged.', keys: /^net\.ping\./ },
  { id: 'cpuTemperature', name: 'CPU temperature and power', usedBy: 'CPU temperature and power.', keys: /^cpu\.(temp|power)$/ },
  { id: 'cpuFan', name: 'CPU fan', usedBy: 'CPU fan speed.', keys: /^cpu\.fan$/ },
];

/** The sources of some data (a widget's bind targets; actions and other data have none), in list order, once each. */
export function sourcesOf(keys: readonly string[]): DataSource[] {
  return DATA_SOURCES.filter(source => keys.some(key => source.keys.test(key)));
}

/** The body of PUT /api/admin/settings with only these sources' fields; the server keeps every other one. */
export interface SourceChange {
  libreHardwareMonitor?: { dataUrl?: string; cpuFan?: string };
  network?: { adapter?: string; pingHost?: string };
}

export function sourceChange(form: SettingsForm, ids: readonly DataSourceId[]): SourceChange {
  const change: SourceChange = {};
  if (ids.includes('networkCard')) change.network = { ...change.network, adapter: form.networkAdapter.trim() };
  if (ids.includes('ping')) change.network = { ...change.network, pingHost: form.pingHost.trim() };
  if (ids.includes('cpuTemperature')) change.libreHardwareMonitor = { ...change.libreHardwareMonitor, dataUrl: form.dataUrl.trim() };
  if (ids.includes('cpuFan')) change.libreHardwareMonitor = { ...change.libreHardwareMonitor, cpuFan: form.cpuFan.trim() };
  return change;
}

/** The form's fields of each source, as FormErrors and the form name them. */
const FIELDS: Record<DataSourceId, (keyof SettingsForm)[]> = {
  networkCard: ['networkAdapter'],
  ping: ['pingHost'],
  cpuTemperature: ['dataUrl'],
  cpuFan: ['cpuFan'],
};

const fieldsOf = (ids: readonly DataSourceId[]) => ids.flatMap(id => FIELDS[id]);

/** The problems in these sources' fields only, so a field shown elsewhere can't block their Save. */
export function sourceErrors(errors: FormErrors, ids: readonly DataSourceId[]): FormErrors {
  const fields = fieldsOf(ids);
  return Object.fromEntries(Object.entries(errors).filter(([field]) => fields.includes(field as keyof SettingsForm)));
}

/** The form with these sources' fields taken from another (what the server saved, or the saved state on Revert). */
export function withSourceFields(form: SettingsForm, from: SettingsForm, ids: readonly DataSourceId[]): SettingsForm {
  return { ...form, ...Object.fromEntries(fieldsOf(ids).map(field => [field, from[field]])) };
}

/** What each source is set to when nothing is set, as the server has it (DeskSettings.Defaults): the Default buttons. */
const DEFAULTS: Record<DataSourceId, Partial<SettingsForm>> = {
  networkCard: { networkAdapter: '' },
  ping: { pingHost: '1.1.1.1' },
  cpuTemperature: { dataUrl: DEFAULT_LHM_URL },
  cpuFan: { cpuFan: '' },
};

export function sourceDefaults(id: DataSourceId): Partial<SettingsForm> {
  return DEFAULTS[id];
}

/** Whether the source is set as by default (in what would be saved), so its Default button has nothing to do. */
export function isDefault(form: SettingsForm, id: DataSourceId): boolean {
  return Object.entries(DEFAULTS[id]).every(([field, value]) => String(form[field as keyof SettingsForm]).trim() === value);
}

/** The sources whose fields differ from what is saved, in list order. */
export function changedSources(form: SettingsForm, saved: SettingsForm): DataSource[] {
  return DATA_SOURCES.filter(source => sourceChanged(form, saved, [source.id]));
}

/** Whether these sources' fields differ from what is saved, in what would be saved (" 1.1.1.1 " is 1.1.1.1). */
export function sourceChanged(form: SettingsForm, saved: SettingsForm, ids: readonly DataSourceId[]): boolean {
  return fieldsOf(ids).some(field => String(form[field]).trim() !== String(saved[field]).trim());
}
