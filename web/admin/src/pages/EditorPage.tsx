import { useEffect, useMemo, useRef, useState } from 'react';
import type { Layout } from 'react-grid-layout';

import type { Dashboard, Threshold } from '@protocol/types';

import type { AdminDashboards, AdminSettings } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote } from '../components';
import { useDashboardsChanged } from '../desk';
import { AddWidgetPanel } from '../editor/AddWidgetPanel';
import { Field } from '../editor/fields';
import { useCatalog, useGpuNames } from '../editor/live';
import {
  MAX_PAGES,
  PROFILES,
  addPage,
  addWidget,
  changeKind,
  changeProfile,
  editorProblems,
  movePage,
  moveWidgets,
  newDashboard,
  placeAll,
  removePage,
  removeWidget,
  renamePage,
  sameJson,
  thresholdProblems,
  updateWidget,
  type NewWidget,
} from '../editor/model';
import { PhonePreview } from '../editor/PhonePreview';
import { presetsFrom } from '../editor/presets';
import { WidgetPanel } from '../editor/WidgetPanel';
import { setLeaveGuard } from '../leave-guard';
import { useAdmin } from '../use-admin';
import '../editor/editor.css';

/** The Dashboards tab puts the id here before it opens the editor. */
export const OPEN_IN_EDITOR = 'deskdash.editor.open';

const toError = (failure: unknown) => (failure instanceof AdminError ? failure : new AdminError(String(failure), 0));

export function EditorPage() {
  const list = useAdmin<AdminDashboards>('/api/admin/dashboards');
  const settings = useAdmin<AdminSettings>('/api/admin/settings');
  const { catalog, error: catalogError } = useCatalog();
  const gpuNames = useGpuNames();
  const presets = useMemo(() => (catalog ? presetsFrom(catalog, gpuNames) : []), [catalog, gpuNames]);
  const keys = useMemo(() => new Map((catalog?.keys ?? []).map(k => [k.key, k])), [catalog]);

  // The dashboard as the server has it (undefined while a new one is not saved yet) and the one being edited.
  const [openId, setOpenId] = useState<string | undefined>(() => sessionStorage.getItem(OPEN_IN_EDITOR) ?? undefined);
  const [isNew, setIsNew] = useState(false);
  const [saved, setSaved] = useState<Dashboard>();
  const [draft, setDraft] = useState<Dashboard>();
  const [loadError, setLoadError] = useState<AdminError>();
  const [reloadVersion, setReloadVersion] = useState(0);

  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [addError, setAddError] = useState<string>();
  const [creating, setCreating] = useState(false);

  // Thresholds of every key, edited with the widgets and saved with the dashboard.
  const [savedThresholds, setSavedThresholds] = useState<Record<string, Threshold>>();
  const [thresholds, setThresholds] = useState<Record<string, Threshold>>({});

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedAt, setSavedAt] = useState<number>();

  const dashboardDirty = draft !== undefined && (saved === undefined || !sameJson(draft, saved));
  const thresholdsDirty = savedThresholds !== undefined && !sameThresholds(thresholds, savedThresholds);
  const dirty = dashboardDirty || thresholdsDirty;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (settings.data && savedThresholds === undefined) {
      setSavedThresholds(settings.data.settings.thresholds);
      setThresholds(settings.data.settings.thresholds);
    }
  }, [settings.data, savedThresholds]);

  // Open the first dashboard when none is chosen, or the chosen one is gone.
  useEffect(() => {
    if (!list.data || isNew) return;
    const ids = list.data.dashboards.map(d => d.id);
    if (!openId || !ids.includes(openId)) setOpenId(ids[0]);
  }, [list.data, openId, isNew]);

  useEffect(() => {
    if (!openId || isNew) return;
    let current = true;
    adminFetch<Dashboard>(`/api/dashboards/${encodeURIComponent(openId)}`)
      .then(answer => {
        if (!current) return;
        const placed = placeAll(answer);
        setSaved(placed);
        setDraft(placed);
        setLoadError(undefined);
        setPageIndex(i => Math.min(i, placed.pages.length - 1));
        setSelected(s => (s && placed.pages.some(p => p.widgets.some(w => w.id === s)) ? s : undefined));
      })
      .catch(failure => {
        if (current) setLoadError(toError(failure));
      });
    return () => {
      current = false;
    };
  }, [openId, isNew, reloadVersion]);

  // Saved here or elsewhere (another tab, a file edited by hand): follow it, unless there are unsaved changes.
  useDashboardsChanged(() => {
    list.reload();
    if (!dirtyRef.current) setReloadVersion(v => v + 1);
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const stopGuard = setLeaveGuard(() => window.confirm('Leave the editor? Unsaved changes are lost.'));
    return () => {
      window.removeEventListener('beforeunload', warn);
      stopGuard();
    };
  }, [dirty]);

  const page = draft?.pages[Math.min(pageIndex, draft.pages.length - 1)];
  const currentPage = draft ? Math.min(pageIndex, draft.pages.length - 1) : 0;
  const selectedWidget = page?.widgets.find(w => w.id === selected);
  const problems = useMemo(() => (draft ? editorProblems(draft) : []), [draft]);
  const thresholdErrors = Object.entries(thresholds).flatMap(([key, t]) => thresholdProblems(t).map(p => `${key}: ${p}`));
  const canSave = dirty && !saving && thresholdErrors.length === 0 && !!draft?.name.trim();

  function leave(): boolean {
    return !dirty || window.confirm('Leave this dashboard? Unsaved changes are lost.');
  }

  function open(id: string) {
    if (id === openId && !isNew) return;
    if (!leave()) return;
    sessionStorage.setItem(OPEN_IN_EDITOR, id);
    setIsNew(false);
    setOpenId(id);
    setPageIndex(0);
    setSelected(undefined);
    setThresholds(savedThresholds ?? {});
  }

  function create(name: string, profile: string) {
    if (!leave()) return;
    const taken = new Set(list.data?.dashboards.map(d => d.id) ?? []);
    const dashboard = newDashboard(name, profile, taken);
    setIsNew(true);
    setOpenId(dashboard.id);
    setSaved(undefined);
    setDraft(dashboard);
    setPageIndex(0);
    setSelected(undefined);
    setCreating(false);
  }

  function edit(change: (d: Dashboard) => Dashboard) {
    setDraft(d => (d ? change(d) : d));
  }

  function onLayout(layout: Layout) {
    edit(d => moveWidgets(d, currentPage, layout));
  }

  function add(widget: NewWidget) {
    if (!draft) return;
    const result = addWidget(draft, currentPage, widget);
    if (result.ok) {
      setDraft(result.dashboard);
      setSelected(result.id);
      setAddError(undefined);
    } else {
      setAddError(result.error);
    }
  }

  function turn(profile: string) {
    if (!draft || profile === draft.profile) return;
    const hasWidgets = draft.pages.some(p => p.widgets.length > 0);
    if (
      hasWidgets &&
      !window.confirm('Change the screen? The widgets of every page are placed again in reading order; what does not fit goes to a new page.')
    ) {
      return;
    }
    setDraft(changeProfile(draft, profile));
    setPageIndex(0);
    setSelected(undefined);
  }

  function setThreshold(key: string, threshold: Threshold | undefined) {
    setThresholds(current => {
      const next = { ...current };
      if (threshold) next[key] = threshold;
      else delete next[key];
      return next;
    });
  }

  async function save() {
    if (!draft || !canSave) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      if (dashboardDirty) {
        await adminFetch(`/api/admin/dashboards/${encodeURIComponent(draft.id)}`, { method: 'PUT', json: draft });
        setSaved(draft);
        setIsNew(false);
        sessionStorage.setItem(OPEN_IN_EDITOR, draft.id);
      }
      if (thresholdsDirty) {
        const answer = await adminFetch<AdminSettings>('/api/admin/settings', { method: 'PUT', json: { thresholds } });
        setSavedThresholds(answer.settings.thresholds);
        setThresholds(answer.settings.thresholds);
      }
      setSavedAt(Date.now());
    } catch (failure) {
      setSaveError(toError(failure));
    } finally {
      setSaving(false);
    }
  }

  function revert() {
    if (isNew) {
      setIsNew(false);
      setDraft(undefined);
      setOpenId(list.data?.dashboards[0]?.id);
    } else {
      setDraft(saved);
    }
    setThresholds(savedThresholds ?? {});
    setSelected(undefined);
  }

  return (
    <div className="editor">
      <header className="page-head">
        <h1>Editor</h1>
        <p className="muted">
          Every page is one phone screen. The tiles here show live values; the real look is on the phone after saving.
        </p>
      </header>

      {list.error && <ErrorNote error={list.error} />}
      {loadError && <ErrorNote error={loadError} />}
      {settings.error && <ErrorNote error={settings.error} />}
      {catalogError && <p className="field-error">The catalog did not load: {catalogError}</p>}

      <section className="card editor-bar">
        <Field label="Dashboard">
          <select className="input" value={isNew ? '' : (openId ?? '')} onChange={event => open(event.target.value)}>
            {isNew && <option value="">{draft?.name} (new, not saved)</option>}
            {list.data?.dashboards.map(d => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        {draft && (
          <>
            <Field label="Name">
              <input
                className="input"
                value={draft.name}
                maxLength={100}
                aria-invalid={!draft.name.trim()}
                onChange={event => edit(d => ({ ...d, name: event.target.value }))}
              />
            </Field>
            <Field label="Screen">
              <select className="input" value={draft.profile} onChange={event => turn(event.target.value)}>
                {PROFILES.map(p => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <span className="muted mono small file-name">{draft.id}.json</span>
          </>
        )}
        <button type="button" className="ghost" onClick={() => setCreating(c => !c)}>
          New dashboard
        </button>
      </section>

      {creating && <NewDashboardForm onCreate={create} onCancel={() => setCreating(false)} />}

      {draft && page && (
        <div className="editor-main">
          <div className="editor-stage">
            <PhonePreview
              dashboard={draft}
              pageIndex={currentPage}
              selectedId={selected}
              keys={keys}
              onSelectPage={i => {
                setPageIndex(i);
                setSelected(undefined);
              }}
              onSelect={setSelected}
              onLayout={onLayout}
            />
            <div className="page-tools">
              <input
                className="input"
                aria-label="Page name"
                value={page.name}
                maxLength={100}
                aria-invalid={!page.name.trim()}
                onChange={event => edit(d => renamePage(d, currentPage, event.target.value))}
              />
              <button
                type="button"
                className="ghost"
                title="Move the page left"
                disabled={currentPage === 0}
                onClick={() => {
                  edit(d => movePage(d, currentPage, -1));
                  setPageIndex(currentPage - 1);
                }}>
                ◀
              </button>
              <button
                type="button"
                className="ghost"
                title="Move the page right"
                disabled={currentPage === draft.pages.length - 1}
                onClick={() => {
                  edit(d => movePage(d, currentPage, 1));
                  setPageIndex(currentPage + 1);
                }}>
                ▶
              </button>
              <button
                type="button"
                className="ghost"
                disabled={draft.pages.length >= MAX_PAGES}
                onClick={() => {
                  const result = addPage(draft);
                  if (result.ok) {
                    setDraft(result.dashboard);
                    setPageIndex(result.dashboard.pages.length - 1);
                    setSelected(undefined);
                  }
                }}>
                Add page
              </button>
              <button
                type="button"
                className="danger"
                disabled={draft.pages.length <= 1}
                onClick={() => {
                  if (page.widgets.length > 0 && !window.confirm(`Delete the page "${page.name}" and its ${page.widgets.length} widgets?`)) return;
                  edit(d => removePage(d, currentPage));
                  setPageIndex(Math.max(0, currentPage - 1));
                  setSelected(undefined);
                }}>
                Delete page
              </button>
            </div>
          </div>

          <aside className="editor-side">
            {selectedWidget ? (
              <>
                <button type="button" className="ghost back" onClick={() => setSelected(undefined)}>
                  ← Add a widget
                </button>
                <WidgetPanel
                  widget={selectedWidget}
                  catalog={catalog}
                  thresholds={thresholds}
                  onChange={widget => edit(d => updateWidget(d, currentPage, selectedWidget.id, () => widget))}
                  onKind={kind => {
                    const result = changeKind(draft, currentPage, selectedWidget.id, kind);
                    if (!result.ok) return result.error;
                    setDraft(result.dashboard);
                    return undefined;
                  }}
                  onThreshold={setThreshold}
                  onRemove={() => {
                    edit(d => removeWidget(d, currentPage, selectedWidget.id));
                    setSelected(undefined);
                  }}
                />
              </>
            ) : (
              <AddWidgetPanel presets={presets} error={addError} onAdd={add} />
            )}
          </aside>
        </div>
      )}

      {draft && (
        <div className="save-bar">
          {problems.length > 0 && (
            <div className="notice">
              <p className="strong">The phone will not show everything well yet:</p>
              <ul className="problem-list">
                {problems.map(p => (
                  <li key={p.text}>
                    {p.widgetId && p.pageIndex !== undefined ? (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setPageIndex(p.pageIndex!);
                          setSelected(p.widgetId);
                        }}>
                        {p.text}
                      </button>
                    ) : (
                      p.text
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {thresholdErrors.length > 0 && (
            <p className="field-error">Fix the thresholds before saving: {thresholdErrors.join(' ')}</p>
          )}
          {saveError && <ErrorNote error={saveError} />}
          <div className="save-actions">
            <span className="muted">
              {dirty
                ? isNew
                  ? 'New dashboard, not saved yet.'
                  : 'Unsaved changes.'
                : savedAt
                  ? 'Saved. Phones show it at once.'
                  : 'Phones show the dashboard as it is saved.'}
            </span>
            <button type="button" className="ghost" disabled={!dirty || saving} onClick={revert}>
              Revert
            </button>
            <button type="button" className="primary" disabled={!canSave} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function NewDashboardForm({ onCreate, onCancel }: { onCreate: (name: string, profile: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [profile, setProfile] = useState<string>(PROFILES[0].value);

  return (
    <form
      className="card editor-bar"
      onSubmit={event => {
        event.preventDefault();
        if (name.trim()) onCreate(name, profile);
      }}>
      <Field label="Name of the new dashboard">
        <input className="input" value={name} autoFocus maxLength={100} onChange={event => setName(event.target.value)} />
      </Field>
      <Field label="Screen">
        <select className="input" value={profile} onChange={event => setProfile(event.target.value)}>
          {PROFILES.map(p => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <button type="submit" className="primary" disabled={!name.trim()}>
        Create
      </button>
      <button type="button" className="ghost" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

function sameThresholds(a: Record<string, Threshold>, b: Record<string, Threshold>): boolean {
  const keys = Object.keys(a);
  const normal = (t: Threshold) => [t.warning, t.critical, t.warningColor ?? null, t.criticalColor ?? null, t.blink];
  return keys.length === Object.keys(b).length && keys.every(k => b[k] !== undefined && sameJson(normal(a[k]), normal(b[k])));
}
