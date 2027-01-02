import { useEffect, useMemo, useRef, useState } from 'react';
import type { Layout } from 'react-grid-layout';

import type { Dashboard } from '@protocol/types';
import { WidgetStyles, widgetStyle } from '@widget-styles';

import { edition } from '@edition';

import type { AdminDashboards } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading } from '../components';
import { useDashboardsChanged } from '../desk';
import { AddWidgetPanel } from '../editor/AddWidgetPanel';
import { CoveredPanel } from '../editor/CoveredPanel';
import { Field } from '../editor/fields';
import { HeadWidgetPanel } from '../editor/HeadWidgetPanel';
import { NewDashboardDialog } from '../editor/NewDashboardDialog';
import { useCatalog, useGpuNames } from '../editor/live';
import {
  citiesOf,
  COVERED_SELECTION,
  MAX_PAGES,
  PROFILES,
  addPage,
  addWidget,
  changeData,
  changeKind,
  changeProfile,
  coveredText,
  editorProblems,
  addHeadWidget,
  headIndexOf,
  hideTopBar,
  headOf,
  headSelection,
  type GridPoint,
  movePage,
  moveWidgets,
  newDashboard,
  nextHeadKind,
  placeAll,
  previewMode,
  removePage,
  removeWidget,
  renamePage,
  sameJson,
  selectionAfter,
  updateWidget,
  type NewWidget,
} from '../editor/model';
import { PhonePreview } from '../editor/PhonePreview';
import { DEVICE_PRESETS, ONLINE_PRESETS, presetsFrom, startOf } from '../editor/presets';
import { useSourceSettings } from '../editor/SourceTab';
import { WidgetPanel } from '../editor/WidgetPanel';
import { isLeaving, setLeaveGuard } from '../leave-guard';
import { useAdmin } from '../use-admin';
import '../editor/editor.css';

/** The Dashboards tab puts the id here before it opens the editor. */
export const OPEN_IN_EDITOR = 'deskdash.editor.open';
/**
 * Set by the Dashboards page's New dashboard window: { name, profile } of the dashboard to make; the editor opens it
 * as new (not saved until Save).
 */
export const CREATE_IN_EDITOR = 'deskdash.editor.create';

/** Opens the editor with this dashboard. */
export function editDashboard(id: string): void {
  sessionStorage.setItem(OPEN_IN_EDITOR, id);
  window.location.hash = '#/editor';
}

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
  const presets = useMemo(() => [...(catalog ? presetsFrom(catalog, gpuNames) : []), ...ONLINE_PRESETS, ...DEVICE_PRESETS], [catalog, gpuNames]);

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
  /** The widget being dragged from the list onto the page. */
  const [adding, setAdding] = useState<NewWidget>();
  const [creating, setCreating] = useState(false);
  // A dashboard made in the Dashboards page's window: opened as new once the list (for a free id) is in. Asked once:
  // a reload of the editor later doesn't make it again.
  const requested = useRef(requestedDashboard());
  useEffect(() => sessionStorage.removeItem(CREATE_IN_EDITOR), []);

  // The phone app may not be built: the server then answers the embed with its "build the preview" page. The phone
  // shows only that, with a button to the simple preview (widgets as their names, so editing still works); the
  // button is shown only then.
  const [previewBuilt, setPreviewBuilt] = useState<boolean>();
  const [simple, setSimple] = useState(false);
  useEffect(() => {
    let current = true;
    fetch(edition.embedUrl, { cache: 'no-store' })
      .then(response => {
        if (current) setPreviewBuilt(response.ok);
      })
      .catch(() => {
        if (current) setPreviewBuilt(false);
      });
    return () => {
      current = false;
    };
  }, []);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AdminError>();
  const [savedAt, setSavedAt] = useState<number>();

  const dirty = draft !== undefined && (saved === undefined || !sameJson(draft, saved));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // The data source settings of the widgets' Source tabs: saved apart from the dashboard, asked about like it.
  const sourceSettings = useSourceSettings();
  const sourcesDirty = sourceSettings.changed.length > 0;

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
        setSelected(s => selectionAfter(placed, s));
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
    if (!dirty && !sourcesDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!isLeaving()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    const what = dirty && sourcesDirty ? 'Unsaved changes and data source settings are lost.' : dirty ? 'Unsaved changes are lost.' : 'Unsaved data source settings are lost.';
    const stopGuard = setLeaveGuard(() => window.confirm(`Leave the editor? ${what}`));
    return () => {
      window.removeEventListener('beforeunload', warn);
      stopGuard();
    };
  }, [dirty, sourcesDirty]);

  const page = draft?.pages[Math.min(pageIndex, draft.pages.length - 1)];
  const currentPage = draft ? Math.min(pageIndex, draft.pages.length - 1) : 0;
  // While the phone app is not built and the simple preview is off, the page tools are off too: without the app
  // (or its names) the pages show nothing. The simple preview is the way to edit.
  const previewOff = previewMode(previewBuilt, simple) === 'build';
  const selectedWidget = page?.widgets.find(w => w.id === selected);
  const selectedId = selectedWidget?.id;
  const headIndex = headIndexOf(selected);
  const covered = selected === COVERED_SELECTION;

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

  /** A change from the mini widget panel; the selection follows a moved widget and clears when it is removed. */
  function changeHead(next: Dashboard) {
    setDraft(next);
    if (headIndex === undefined || !draft) return;
    const before = headOf(draft);
    const after = headOf(next);
    if (after.length < before.length) {
      setSelected(undefined);
      return;
    }
    const moved = [headIndex - 1, headIndex + 1].find(
      j => j >= 0 && j < before.length && sameJson(after[j], before[headIndex]) && sameJson(after[headIndex], before[j]),
    );
    if (moved !== undefined) setSelected(headSelection(moved));
  }

  function onLayout(layout: Layout) {
    edit(d => moveWidgets(d, currentPage, layout));
  }

  /** At the first free place, or where it was dropped. */
  function add(widget: NewWidget, at?: GridPoint) {
    // The list goes away when the widget is selected, and with it the end of the drag.
    setAdding(undefined);
    if (!draft) return;
    const result = addWidget(draft, currentPage, widget, at);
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
        <p className="muted">Every page is one phone screen, shown here as on the device, with live values.</p>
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
            {/* How the widgets look, on the device and in the preview (mobile/constants/widget-styles.ts). */}
            <Field label="Widget style">
              <select
                className="input"
                value={widgetStyle(draft.style).id}
                onChange={event => edit(d => ({ ...d, style: event.target.value }))}>
                {Object.values(WidgetStyles).map(style => (
                  <option key={style.id} value={style.id}>
                    {style.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Top bar">
              <select
                className="input"
                title="The line with the pages, the time and the buttons. Hidden, it leaves its room to the widgets; a tap on the line at the top of the screen shows it."
                value={draft.hideTopBar ? 'hidden' : 'shown'}
                onChange={event => {
                  const hide = event.target.value === 'hidden';
                  edit(d => hideTopBar(d, hide));
                }}>
                <option value="shown">Always shown</option>
                <option value="hidden">Hidden until tapped</option>
              </select>
            </Field>
            {/* Opens beside the phone, where a widget's options do. */}
            <Field label="Covered by a stand" group>
              <button
                type="button"
                className="input covered-open"
                aria-expanded={covered}
                title="The part of the screen a stand hides at the bottom"
                onClick={() => setSelected(covered ? undefined : COVERED_SELECTION)}>
                {coveredText(draft)}
              </button>
            </Field>
          </>
        )}
        <button type="button" className="ghost" onClick={() => setCreating(true)}>
          New dashboard
        </button>
      </section>

      {creating && <NewDashboardDialog onCreate={create} onClose={() => setCreating(false)} />}

      {/* Above the phone and the panel: everything on the dashboard that the phone will not show well. */}
      {draft && problems.length > 0 && (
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

      {draft && page && (
        <div className="editor-main">
          <div className="editor-stage">
            <PhonePreview
              dashboard={draft}
              pageIndex={currentPage}
              selectedId={selected}
              previewBuilt={previewBuilt}
              simple={simple}
              onSelectPage={i => {
                setPageIndex(i);
                setSelected(undefined);
              }}
              onSelect={setSelected}
              onAddHead={() => {
                const kind = nextHeadKind(draft);
                if (kind === undefined) return;
                edit(d => addHeadWidget(d, kind));
                setSelected(headSelection(headOf(draft).length));
              }}
              onLayout={onLayout}
              adding={adding}
              onDropNew={add}
              several={(list.data?.dashboards.length ?? 0) + (isNew ? 1 : 0) > 1}
            />
            {previewBuilt === false && (
              <div className="preview-fallback" role="note">
                <span className="muted">
                  {simple
                    ? 'Simple preview: the widgets as their names, for editing without the phone app.'
                    : 'The phone app is not built: the preview shows its build page.'}
                </span>
                <button type="button" className="ghost" onClick={() => setSimple(v => !v)}>
                  {simple ? 'Back to the build page' : 'Simple preview'}
                </button>
              </div>
            )}
            <div className="page-tools">
              <select
                className="input"
                aria-label="Open page"
                disabled={previewOff}
                value={currentPage}
                onChange={event => {
                  setPageIndex(Number(event.target.value));
                  setSelected(undefined);
                }}>
                {draft.pages.map((p, i) => (
                  <option key={p.id} value={i}>
                    {p.name || '—'}
                  </option>
                ))}
              </select>
              <input
                className="input"
                aria-label="Page name"
                value={page.name}
                maxLength={100}
                aria-invalid={!page.name.trim()}
                disabled={previewOff}
                onChange={event => edit(d => renamePage(d, currentPage, event.target.value))}
              />
              <button
                type="button"
                className="ghost"
                title="Move the page left"
                disabled={previewOff || currentPage === 0}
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
                disabled={previewOff || currentPage === draft.pages.length - 1}
                onClick={() => {
                  edit(d => movePage(d, currentPage, 1));
                  setPageIndex(currentPage + 1);
                }}>
                ▶
              </button>
              <button
                type="button"
                className="ghost"
                disabled={previewOff || draft.pages.length >= MAX_PAGES}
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
                disabled={previewOff || draft.pages.length <= 1}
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
            {(selectedWidget || headIndex !== undefined || covered) && (
              <button type="button" className="ghost back" onClick={() => setSelected(undefined)}>
                ← Add a widget
              </button>
            )}

            {/* Saving at the top of the column (under the way back to adding widgets), whether a widget is selected or not. */}
            <section className={`card editor-save${dirty ? ' dirty' : ''}`} aria-label="Save">
              <div className="save-actions">
                <span className="muted">
                  {dirty
                    ? isNew
                      ? 'New, not saved yet.'
                      : 'Unsaved changes.'
                    : savedAt
                      ? 'Saved. Devices show it at once.'
                      : 'All saved.'}
                </span>
                <button type="button" className="ghost" disabled={!dirty || saving} onClick={revert}>
                  Revert
                </button>
                <button type="button" className="primary" disabled={!canSave} onClick={() => void save()}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
              {saveError && <ErrorNote error={saveError} />}
            </section>

            {headIndex !== undefined ? (
              <HeadWidgetPanel dashboard={draft} index={headIndex} onChange={changeHead} />
            ) : covered ? (
              <CoveredPanel dashboard={draft} onEdit={edit} />
            ) : selectedWidget ? (
              <>
                <WidgetPanel
                  widget={selectedWidget}
                  catalog={catalog}
                  gpuNames={gpuNames}
                  start={startOf(presets, selectedWidget)}
                  cities={citiesOf(draft)}
                  style={draft.style}
                  sourceSettings={sourceSettings}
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
                onAdd={widget => add(widget)}
                onDrag={setAdding}
              />
            )}
          </aside>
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
