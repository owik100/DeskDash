import { useEffect, useMemo, useState } from 'react';

import { edition } from '@edition';

import type { AdminSettings, AdminStatus } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ActionIcon, ErrorNote, Loading } from '../components';
import { DataSourceFields } from '../data-source-fields';
import { changedSources, sourceChange, sourceChanged, sourceErrors, withSourceFields, type DataSource, type DataSourceId } from '../data-sources';
import { SETTINGS_ADDRESS } from '../sections';
import { formFrom, validate, type SettingsForm } from '../settings-form';
import { useAdmin } from '../use-admin';

/**
 * The data source settings as the editor edits them (the Source tab of each widget): one form for the whole editor,
 * kept by EditorPage, so an edit survives switching tabs or widgets, and the editor asks before leaving with it unsaved.
 */
export interface SourceSettings {
  /** What the server has saved; undefined until loaded (or in the simulation, which has none). */
  settings: AdminSettings | undefined;
  loadError: AdminError | undefined;
  form: SettingsForm | undefined;
  baseline: SettingsForm | undefined;
  /** Sources with unsaved edits, in list order. */
  changed: DataSource[];
  update: (change: Partial<SettingsForm>) => void;
  /** Saves these sources' fields only; resolves when done (the error is in saveError). */
  save: (ids: readonly DataSourceId[]) => Promise<void>;
  revert: (ids: readonly DataSourceId[]) => void;
  saving: boolean;
  saveError: AdminError | undefined;
  /** The sources saved last, until the next edit: "Saved." shows only beside them. */
  savedIds: readonly DataSourceId[];
}

export function useSourceSettings(): SourceSettings {
  const loaded = useAdmin<AdminSettings>('/api/admin/settings');
  const [saved, setSaved] = useState<AdminSettings>();
  const [form, setForm] = useState<SettingsForm>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedIds, setSavedIds] = useState<readonly DataSourceId[]>([]);

  const settings = saved ?? loaded.data;
  const baseline = useMemo(() => (settings ? formFrom(settings.settings) : undefined), [settings]);

  useEffect(() => {
    if (baseline && !form) setForm(baseline);
  }, [baseline, form]);

  return {
    settings,
    loadError: loaded.error,
    form,
    baseline,
    changed: form && baseline ? changedSources(form, baseline) : [],
    update: change => {
      setSavedIds([]);
      setForm(f => (f ? { ...f, ...change } : f));
    },
    save: async ids => {
      if (!form) return;
      setSaving(true);
      setSaveError(undefined);
      try {
        const answer = await adminFetch<AdminSettings>('/api/admin/settings', { method: 'PUT', json: sourceChange(form, ids) });
        // These take what the server saved; edits in other sources' fields (another widget's tab) stay.
        setForm(f => (f ? withSourceFields(f, formFrom(answer.settings), ids) : f));
        setSaved(answer);
        setSavedIds(ids);
      } catch (failure) {
        setSaveError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
      } finally {
        setSaving(false);
      }
    },
    revert: ids => {
      setSaveError(undefined);
      setForm(f => (f && baseline ? withSourceFields(f, baseline, ids) : f));
    },
    saving,
    saveError,
    savedIds,
  };
}

/**
 * The Source tab of a widget whose data has settings of its own (the network card, where the ping goes, where the CPU
 * temperature comes from): the same fields as Settings → Data sources, saved to the server's settings with their own
 * Save, apart from the dashboard. They are shared by every widget showing that data.
 */
export function SourceTab({ sources, state }: { sources: DataSource[]; state: SourceSettings }) {
  if (edition.simulation) {
    return (
      <p className="option-note">
        This simulation has no server to set. In DeskDash on your PC, the settings of this data are here:{' '}
        {sources.map(s => s.name.toLowerCase()).join(', ')}.
      </p>
    );
  }
  return <SourceForm sources={sources} state={state} />;
}

function SourceForm({ sources, state }: { sources: DataSource[]; state: SourceSettings }) {
  const ids = sources.map(s => s.id);
  const withCpu = ids.includes('cpuTemperature') || ids.includes('cpuFan');
  // The CPU temperature's and fan's states, kept current while their source is shown.
  const status = useAdmin<AdminStatus>('/api/admin/status', withCpu ? 5_000 : undefined);
  const { settings, form, baseline } = state;

  if (state.loadError && !settings) return <ErrorNote error={state.loadError} />;
  if (!form || !baseline || !settings) return <Loading />;

  const errors = sourceErrors(validate(form), ids);
  const valid = Object.keys(errors).length === 0;
  const changed = sourceChanged(form, baseline, ids);
  const elsewhere = state.changed.filter(source => !ids.includes(source.id));
  const justSaved = state.savedIds.length > 0 && ids.every(id => state.savedIds.includes(id));
  const cpuTemperature = status.data?.features.find(f => f.feature === 'cpuTemperature');
  const cpuFan = status.data?.features.find(f => f.feature === 'cpuFan');

  return (
    <form
      className="source-tab"
      onSubmit={event => {
        event.preventDefault();
        if (!valid) return;
        // A new LibreHardwareMonitor address: its state is known after the first read (about a second).
        void state.save(ids).then(() => withCpu && window.setTimeout(status.reload, 1_500));
      }}>
      <p className="option-note">Shared by every widget that shows this data, on every dashboard. Saved to the server's settings, apart from the dashboard.</p>
      {settings.fileError && <p className="field-error">settings.json has an error: fix it in Settings before saving here.</p>}
      {sources.map(source => (
        <div key={source.id} className="source-group">
          <div className="source-name">{source.name}</div>
          <div className="setting-rows source-rows">
            <DataSourceFields source={source} form={form} update={state.update} errors={errors} cpuTemperature={cpuTemperature} cpuFan={cpuFan} compact />
          </div>
        </div>
      ))}
      {state.saveError && <ErrorNote error={state.saveError} />}
      <div className="source-actions">
        <span className="muted small-text grow">{changed ? (valid ? 'Unsaved changes.' : 'Fix the marked field to save.') : justSaved ? 'Saved.' : ''}</span>
        <button type="button" className="ghost with-icon" disabled={!changed || state.saving} onClick={() => state.revert(ids)}>
          <ActionIcon name="revert" />
          Revert
        </button>
        <button type="submit" className="primary with-icon" disabled={!changed || !valid || state.saving || !!settings.fileError}>
          <ActionIcon name="save" />
          {state.saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {elsewhere.length > 0 && (
        <p className="option-note">
          Unsaved changes in {elsewhere.map(s => s.name).join(', ')}: saved from a widget that shows that data, or lost when
          leaving the editor.
        </p>
      )}
      {/* Through the menu's leave question: unsaved changes here or in the dashboard are asked about first. */}
      <a className="link-button" href={SETTINGS_ADDRESS.sources}>
        All data sources →
      </a>
    </form>
  );
}
