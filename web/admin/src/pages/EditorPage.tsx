import { useEffect, useMemo, useRef, useState } from 'react';
import type { Layout } from 'react-grid-layout';

import type { Dashboard } from '@protocol/types';

import type { AdminDashboards } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading } from '../components';
import { useDashboardsChanged } from '../desk';
import { AddWidgetPanel } from '../editor/AddWidgetPanel';
import { Field } from '../editor/fields';
import { NewDashboardDialog } from '../editor/NewDashboardDialog';
import { useCatalog, useGpuNames } from '../editor/live';
import {
  MAX_PAGES,
  PROFILES,
  addPage,
  addWidget,
  changeData,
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
  updateWidget,
  type NewWidget,
} from '../editor/model';
import { PhonePreview, type PreviewLook } from '../editor/PhonePreview';
import { presetsFrom } from '../editor/presets';
import { WidgetPanel } from '../editor/WidgetPanel';
import { setLeaveGuard } from '../leave-guard';
import { useAdmin } from '../use-admin';
import '../editor/editor.css';

/** Simple tiles or the phone app's look in the editor, kept in this browser. */
const LOOK_KEY = 'deskdash.editor.look';

const LOOKS: { value: PreviewLook; label: string }[] = [
  { value: 'simple', label: 'Simple' },
  { value: 'full', label: 'Real' },
];

/** The Dashboards tab puts the id here before it opens the editor. */
export const OPEN_IN_EDITOR = 'deskdash.editor.open';
/**
 * Set by the Dashboards page's New dashboard window: { name, profile } of the dashboard to make; the editor opens it
 * as new (not saved until Save).
 */
export const CREATE_IN_EDITOR = 'deskdash.editor.create';

/** The dashboard the Dashboards page asked for, if any (see CREATE_IN_EDITOR). */
function requestedDashboard(): { name: string; profile: string } | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(CREATE_IN_EDITOR) ?? 'null') as { name?: unknown; profile?: unknown } | null;
    return typeof value?.name === 'string' && typeof value.profile === 'string' ? { name: value.name, profile: value.profile } : undefined;
  } catch {
    return undefined;
  }
}

const toError = (failure: unknown) => (failure instanceof AdminError ? failure : new AdminError(String(failure), 0));

export function EditorPage() {
  const list = useAdmin<AdminDashboards>('/api/admin/dashboards');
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
  const [look, setLookState] = useState<PreviewLook>(() => (localStorage.getItem(LOOK_KEY) === 'simple' ? 'simple' : 'full'));
  const setLook = (next: PreviewLook) => {
    setLookState(next);
    localStorage.setItem(LOOK_KEY, next);
  };
  const [addError, setAddError] = useState<string>();
  const [creating, setCreating] = useState(false);
  // A dashboard made in the Dashboards page's window: opened as new once the list (for a free id) is in. Asked once:
  // a reload of the editor later doesn't make it again.
  const requested = useRef(requestedDashboard());
  useEffect(() => sessionStorage.removeItem(CREATE_IN_EDITOR), []);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedAt, setSavedAt] = useState<number>();

  const dirty = draft !== undefined && (saved === undefined || !sameJson(draft, saved));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // A new dashboard just saved: not in the list until it is fetched again, so it is not "gone" meanwhile.
  const justCreated = useRef<string>(undefined);

  // Open the first dashboard when none is chosen, or the chosen one is gone.
  useEffect(() => {
    if (!list.data || isNew) return;
    const ids = list.data.dashboards.map(d => d.id);
    if (openId && openId === justCreated.current) {
      if (ids.includes(openId)) justCreated.current = undefined;
      return;
    }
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
  const selectedId = selectedWidget?.id;

  // Delete removes the selected widget, as its Remove button does; not while typing in a field.
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' || event.repeat || event.defaultPrevented || typingIn(event.target)) return;
      event.preventDefault();
      setDraft(d => (d ? removeWidget(d, currentPage, selectedId) : d));
      setSelected(undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, currentPage]);
  const problems = useMemo(() => (draft ? editorProblems(draft) : []), [draft]);
  const canSave = dirty && !saving && !!draft?.name.trim();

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

  useEffect(() => {
    const wanted = requested.current;
    if (!wanted || !list.data) return;
    requested.current = undefined;
    create(wanted.name, wanted.profile);
    // Only the list is waited for; create is a plain function of this render.
  }, [list.data]);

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

  async function save() {
    if (!draft || !canSave) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      await adminFetch(`/api/admin/dashboards/${encodeURIComponent(draft.id)}`, { method: 'PUT', json: draft });
      if (isNew) {
        justCreated.current = draft.id;
        list.reload();
      }
      setSaved(draft);
      setIsNew(false);
      sessionStorage.setItem(OPEN_IN_EDITOR, draft.id);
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
      {list.loading && !list.data && !list.error && <Loading />}
      {loadError && <ErrorNote error={loadError} />}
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
        <button type="button" className="ghost" onClick={() => setCreating(true)}>
          New dashboard
        </button>
      </section>

      {creating && <NewDashboardDialog onCreate={create} onClose={() => setCreating(false)} />}

      {draft && page && (
        <div className="editor-main">
          <div className="editor-stage">
            <div className="segments look-switch" role="radiogroup" aria-label="Preview">
              {LOOKS.map(l => (
                <button
                  key={l.value}
                  type="button"
                  role="radio"
                  aria-checked={look === l.value}
                  className={look === l.value ? 'on' : undefined}
                  onClick={() => setLook(l.value)}>
                  {l.label}
                </button>
              ))}
            </div>
            <PhonePreview
              look={look}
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
                  gpuNames={gpuNames}
                  start={presets.find(p => p.id === selectedWidget.bind.value)?.widget}
                  onChange={widget => edit(d => updateWidget(d, currentPage, selectedWidget.id, () => widget))}
                  onKind={kind => {
                    const result = changeKind(draft, currentPage, selectedWidget.id, kind, k => catalog?.keys.find(c => c.key === k));
                    if (!result.ok) return result.error;
                    setDraft(result.dashboard);
                    return undefined;
                  }}
                  onData={key => {
                    const result = changeData(
                      draft,
                      currentPage,
                      selectedWidget.id,
                      key,
                      k => presets.find(p => p.id === k)?.widget,
                      k => catalog?.keys.find(c => c.key === k),
                    );
                    if (!result.ok) return result.error;
                    setDraft(result.dashboard);
                    return undefined;
                  }}
                  onRemove={() => {
                    edit(d => removeWidget(d, currentPage, selectedWidget.id));
                    setSelected(undefined);
                  }}
                />
              </>
            ) : (
              <AddWidgetPanel
                presets={presets}
                catalogLoaded={catalog ? 'loaded' : catalogError ? 'failed' : 'loading'}
                error={addError}
                onAdd={add}
              />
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

/** Whether a key goes to a field the user types in, where Delete deletes text (not a checkbox or a button). */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color'].includes(target.type);
}
