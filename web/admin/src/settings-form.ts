/**
 * The Settings page's form, without React: what the fields hold, how they are checked (the same rules as the
 * server's SettingsRules), and the body of PUT /api/admin/settings. Tested with node --test.
 *
 * The Settings tab manages the server only. Warning and critical levels are options of each widget (decision
 * 2026-12-05), set in the editor and saved in the dashboard; the server computes the status from them.
 *
 * Demand.HttpLeaseSeconds is not in the form for now: no data source runs on demand yet, so it changes nothing.
 * Add it back (an "Advanced" section) with the first on-demand module (weather, OBS...). The server still reads it
 * from settings.json, and the panel leaves it out of PUT, so a value set by hand stays.
 */
import type { LhmFan, NetworkAdapter, SettingsChange, SettingsValues } from './admin-types.ts';

/** Where the LibreHardwareMonitor app serves its sensors by default (Options → Remote Web Server). */
export const DEFAULT_LHM_URL = 'http://localhost:8085/data.json';

/** Text as typed: numbers stay strings until saved, so a half-typed "8" or "" is not lost. */
export interface SettingsForm {
  port: string;
  securePort: string;
  dataUrl: string;
  usbAutoForward: boolean;
  adbPath: string;
  /** The network card's id; "" for automatic. */
  networkAdapter: string;
  /** The host to ping; "" for none. */
  pingHost: string;
  /** The CPU fan's id in LibreHardwareMonitor; "" for not chosen (only a fan named CPU). */
  cpuFan: string;
  browserEnabled: boolean;
}

/** Field name ("port", "dataUrl") to what is wrong with it. */
export type FormErrors = Partial<Record<'port' | 'securePort' | 'dataUrl' | 'pingHost', string>>;

export function formFrom(settings: SettingsValues): SettingsForm {
  return {
    port: String(settings.server.port),
    securePort: String(settings.server.securePort),
    dataUrl: settings.libreHardwareMonitor.dataUrl,
    usbAutoForward: settings.usb.autoForward,
    adbPath: settings.usb.adbPath,
    networkAdapter: settings.network.adapter,
    pingHost: settings.network.pingHost,
    cpuFan: settings.libreHardwareMonitor.cpuFan,
    browserEnabled: settings.browser.enabled,
  };
}

/** A number as typed ("80", " 2.5 ", "2,5"), or undefined when it isn't one. */
export function parseNumber(text: string): number | undefined {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

export function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * A host to ping as the server takes it (DeskSettings.IsPingHost, same rule): a name ("router.local", "my_pc":
 * letters, digits, "-" and "_", no "-" at either end of a part), an IPv4 address, or an IPv6 one without a zone or
 * brackets; not a web address with "http://", a port or a path.
 */
export function isPingHost(text: string): boolean {
  if (text.length === 0 || text.length > 253) return false;
  if (text.includes(':')) return /^[0-9a-f:.]+$/i.test(text) && isIpv6(text);
  const label = '[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?';
  return new RegExp(`^${label}(?:\\.${label})*\\.?$`, 'i').test(text);
}

/** An IPv6 address as the browser's own address parser takes it ("fe80::1"; not "dead:beef" or "1::2::3"). */
function isIpv6(text: string): boolean {
  try {
    new URL(`http://[${text}]/`);
    return true;
  } catch {
    return false;
  }
}

/** Every problem in the form; empty when it can be saved. */
export function validate(form: SettingsForm): FormErrors {
  const errors: FormErrors = {};

  const port = parseNumber(form.port);
  if (!isPort(port)) {
    errors.port = 'A whole number from 1 to 65535.';
  }

  const securePort = parseNumber(form.securePort);
  if (!isPort(securePort)) {
    errors.securePort = 'A whole number from 1 to 65535.';
  } else if (securePort === port) {
    errors.securePort = 'Another port than the one for this computer.';
  }

  const url = form.dataUrl.trim();
  if (url !== '' && !isHttpUrl(url)) {
    errors.dataUrl = 'An http:// or https:// address, or empty to turn it off.';
  }

  const host = form.pingHost.trim();
  if (host !== '' && !isPingHost(host)) {
    errors.pingHost = 'A host name or an IP address, such as 1.1.1.1, or empty to turn the ping off.';
  }

  return errors;
}

/** What is typed for OBS and not saved yet, apart from the form above: the server keeps it in another file. */
export interface ObsDraft {
  port: string;
  /** Left out: the saved one stays; "": it is removed. */
  password?: string;
}

/** The draft after a change; undefined when it is what is saved. */
export function obsDraft(savedPort: number, draft: ObsDraft): ObsDraft | undefined {
  return draft.password === undefined && parseNumber(draft.port) === savedPort ? undefined : draft;
}

/** What is wrong with the port, if anything. */
export function obsPortError(draft: ObsDraft | undefined): string | undefined {
  return draft === undefined || isPort(parseNumber(draft.port)) ? undefined : 'A whole number from 1 to 65535.';
}

/** The body of PUT /api/admin/obs; call only when {@link obsPortError} found nothing. */
export function toObsChange(draft: ObsDraft): { port: number; password?: string } {
  return { port: parseNumber(draft.port) as number, ...(draft.password === undefined ? {} : { password: draft.password }) };
}

function isPort(port: number | undefined): port is number {
  return port !== undefined && Number.isInteger(port) && port >= 1 && port <= 65535;
}

/** The body of PUT /api/admin/settings; call only when {@link validate} found nothing. */
export function toSettings(form: SettingsForm): SettingsChange {
  return {
    server: { port: parseNumber(form.port) ?? 0, securePort: parseNumber(form.securePort) ?? 0 },
    libreHardwareMonitor: { dataUrl: form.dataUrl.trim(), cpuFan: form.cpuFan.trim() },
    usb: { autoForward: form.usbAutoForward, adbPath: form.adbPath.trim() },
    network: { adapter: form.networkAdapter.trim(), pingHost: form.pingHost.trim() },
    browser: { enabled: form.browserEnabled },
  };
}

/** Whether the form differs from what is saved (in what it would save, not in how it is typed: "5267" and " 5267 " match). */
export function isChanged(form: SettingsForm, saved: SettingsForm): boolean {
  return (
    form.dataUrl.trim() !== saved.dataUrl.trim() ||
    !sameNumber(form.port, saved.port) ||
    !sameNumber(form.securePort, saved.securePort) ||
    form.usbAutoForward !== saved.usbAutoForward ||
    form.adbPath.trim() !== saved.adbPath.trim() ||
    form.networkAdapter.trim() !== saved.networkAdapter.trim() ||
    form.pingHost.trim() !== saved.pingHost.trim() ||
    form.cpuFan.trim() !== saved.cpuFan.trim() ||
    form.browserEnabled !== saved.browserEnabled
  );
}

function sameNumber(a: string, b: string): boolean {
  const x = parseNumber(a);
  const y = parseNumber(b);
  return x === undefined || y === undefined ? a.trim() === b.trim() : x === y;
}

/** Whether saving changes where phones connect (the HTTPS port), so they need the new address after a restart. */
export function changesTheAddress(form: SettingsForm, saved: SettingsForm): boolean {
  return !sameNumber(form.securePort, saved.securePort);
}

/** Whether saving moves the panel (the HTTP port for this computer), which opens at the new address after a restart. */
export function movesThePanel(form: SettingsForm, saved: SettingsForm): boolean {
  return !sameNumber(form.port, saved.port);
}

/**
 * The "CPU fan" list: not chosen first, then the fans with their speed now ("Fan #1 — 642 rpm"), so the user can tell
 * which one follows the CPU. A chosen fan that is not reported now stays as "<id> (not reported now)".
 */
export function fanChoices(fans: readonly LhmFan[], saved: string): { value: string; label: string }[] {
  const choices = [{ value: '', label: 'Not chosen (only a fan named CPU)' }];
  for (const fan of fans) {
    const speed = fan.rpm === null ? 'no reading' : fan.rpm === 0 ? 'stopped' : `${Math.round(fan.rpm)} rpm`;
    choices.push({ value: fan.id, label: `${fan.name} — ${speed}` });
  }
  const id = saved.trim();
  if (id !== '' && !fans.some(f => f.id === id)) choices.push({ value: id, label: `${id} (not reported now)` });
  return choices;
}

/**
 * The "Network card" list: automatic first, then the cards as "Name — Device" (" (not connected)" when down). A saved
 * card that is not listed any more stays as "<id> (not found)", so saving the page does not quietly switch to another.
 */
export function adapterChoices(adapters: readonly NetworkAdapter[], saved: string): { value: string; label: string }[] {
  const choices = [{ value: '', label: 'Automatic (connected network cards)' }];
  for (const adapter of adapters) {
    const name = adapter.description ? `${adapter.name} — ${adapter.description}` : adapter.name;
    choices.push({ value: adapter.id, label: adapter.connected ? name : `${name} (not connected)` });
  }
  const id = saved.trim();
  if (id !== '' && !adapters.some(a => a.id === id)) choices.push({ value: id, label: `${id} (not found)` });
  return choices;
}
