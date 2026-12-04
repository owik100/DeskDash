/**
 * The Settings page's form, without React: what the fields hold, how they are checked (the same rules as the
 * server's SettingsRules), and the body of PUT /api/admin/settings. Tested with node --test.
 *
 * Demand.HttpLeaseSeconds is not in the form for now: no data source runs on demand yet, so it changes nothing.
 * Add it back (an "Advanced" section) with the first on-demand module (weather, OBS...). The server still reads it
 * from settings.json, and the panel leaves it out of PUT, so a value set by hand stays.
 */
import type { CatalogKey } from '@protocol/types';

import type { SettingsChange, SettingsValues, Threshold } from './admin-types.ts';

/** Where the LibreHardwareMonitor app serves its sensors by default (Options → Remote Web Server). */
export const DEFAULT_LHM_URL = 'http://localhost:8085/data.json';

/** Units of keys that get a threshold row: loads and temperatures. */
const THRESHOLD_UNITS = new Set(['%', '°C']);

/** Prefixes of number keys that are settings, not loads (a volume of 90% is no warning). */
const NOT_LOADS = ['audio.'];

/** Text as typed: numbers stay strings until saved, so a half-typed "8" or "" is not lost. */
export interface SettingsForm {
  port: string;
  dataUrl: string;
  /** One per key with a row; empty warning and critical: no threshold. */
  thresholds: ThresholdRow[];
}

export interface ThresholdRow {
  key: string;
  /** From the catalog; missing for a key in settings.json that this computer doesn't have (e.g. gpu.1). */
  description?: string;
  unit?: string;
  warning: string;
  critical: string;
}

/** Field name ("port", "dataUrl", "threshold:cpu.usage") to what is wrong with it. */
export type FormErrors = Record<string, string>;

export const thresholdField = (key: string) => `threshold:${key}`;

/**
 * The form for saved settings: a threshold row for every load and temperature in the catalog, in catalog order,
 * then keys that have a threshold but are not in the catalog.
 */
export function formFrom(settings: SettingsValues, catalog: readonly CatalogKey[]): SettingsForm {
  const rows: ThresholdRow[] = catalog
    .filter(k => k.type === 'number' && k.unit !== undefined && THRESHOLD_UNITS.has(k.unit) && !NOT_LOADS.some(p => k.key.startsWith(p)))
    .map(k => row(k.key, settings.thresholds[k.key], k.description, k.unit));
  const listed = new Set(rows.map(r => r.key));
  const extra = Object.keys(settings.thresholds)
    .filter(key => !listed.has(key))
    .sort()
    .map(key => row(key, settings.thresholds[key]));

  return {
    port: String(settings.server.port),
    dataUrl: settings.libreHardwareMonitor.dataUrl,
    thresholds: [...rows, ...extra],
  };
}

function row(key: string, threshold: Threshold | undefined, description?: string, unit?: string): ThresholdRow {
  return {
    key,
    ...(description !== undefined ? { description } : {}),
    ...(unit !== undefined ? { unit } : {}),
    warning: threshold ? String(threshold.warning) : '',
    critical: threshold ? String(threshold.critical) : '',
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

/** Every problem in the form; empty when it can be saved. */
export function validate(form: SettingsForm): FormErrors {
  const errors: FormErrors = {};

  const port = parseNumber(form.port);
  if (port === undefined || !Number.isInteger(port) || port < 1 || port > 65535) {
    errors.port = 'A whole number from 1 to 65535.';
  }

  const url = form.dataUrl.trim();
  if (url !== '' && !isHttpUrl(url)) {
    errors.dataUrl = 'An http:// or https:// address, or empty to turn it off.';
  }

  for (const r of form.thresholds) {
    const message = thresholdError(r);
    if (message) errors[thresholdField(r.key)] = message;
  }

  return errors;
}

function thresholdError(r: ThresholdRow): string | undefined {
  const warningEmpty = r.warning.trim() === '';
  const criticalEmpty = r.critical.trim() === '';
  if (warningEmpty && criticalEmpty) return undefined;
  if (warningEmpty || criticalEmpty) return 'Set both, or clear both to turn it off.';

  const warning = parseNumber(r.warning);
  const critical = parseNumber(r.critical);
  if (warning === undefined || critical === undefined) return 'Numbers only.';
  if (warning > critical) return 'Warning must not be above critical.';
  return undefined;
}

/** The body of PUT /api/admin/settings; call only when {@link validate} found nothing. */
export function toSettings(form: SettingsForm): SettingsChange {
  const thresholds: Record<string, Threshold> = {};
  for (const r of form.thresholds) {
    const warning = parseNumber(r.warning);
    const critical = parseNumber(r.critical);
    if (warning !== undefined && critical !== undefined) thresholds[r.key] = { warning, critical };
  }

  return {
    server: { port: parseNumber(form.port) ?? 0 },
    libreHardwareMonitor: { dataUrl: form.dataUrl.trim() },
    thresholds,
  };
}

/** Whether the form differs from what is saved (in what it would save, not in how it is typed: "80" and "80.0" match). */
export function isChanged(form: SettingsForm, saved: SettingsForm): boolean {
  if (form.dataUrl.trim() !== saved.dataUrl.trim()) return true;
  if (!sameNumber(form.port, saved.port)) return true;

  const before = new Map(saved.thresholds.map(r => [r.key, r]));
  return form.thresholds.some(r => {
    const old = before.get(r.key);
    return !old || !sameNumber(r.warning, old.warning) || !sameNumber(r.critical, old.critical);
  });
}

function sameNumber(a: string, b: string): boolean {
  const x = parseNumber(a);
  const y = parseNumber(b);
  return x === undefined || y === undefined ? a.trim() === b.trim() : x === y;
}

/** Whether saving changes where phones connect (the port), so they need the new address after a restart. */
export function changesTheAddress(form: SettingsForm, saved: SettingsForm): boolean {
  return !sameNumber(form.port, saved.port);
}
