import { useEffect, useMemo, useState, type FormEvent } from 'react';

import type { DashboardWidget } from '@protocol/types';

import { MAX_WIDGET_APPS, letterOf, tileColor } from '../../../../mobile/lib/apps/apps.ts';
import type { AdminApp, AdminDevices, InstalledApp } from '../admin-types';
import { adminFetch } from '../api';
import { DataPicker, type DataChoice } from './DataPicker';
import { Field } from './fields';
import { appIdsOf, setApps } from './model';
import type { KeyGroup } from './presets';

const API = '/api/admin/apps';
const textOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** Before the target of an app of the Start menu in the picker, whose other choices are ids. */
const START_MENU = 'start:';

/**
 * The apps of an apps widget in the order it shows them: chosen from those added before or from the Start menu, or a new
 * one by its file or web address. The server keeps them, so a device sends only which one to open.
 */
export function AppsFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const ids = appIdsOf(widget);
  const [apps, setSaved] = useState<readonly AdminApp[]>();
  const [installed, setInstalled] = useState<readonly InstalledApp[]>([]);
  const [listError, setListError] = useState<string>();
  /** No device may open them yet: they would only say so. */
  const [noneAllowed, setNoneAllowed] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const full = ids.length >= MAX_WIDGET_APPS;

  useEffect(() => {
    const abort = new AbortController();
    const get = <T,>(path: string) => adminFetch<T>(path, { signal: abort.signal });
    const failed = (failure: unknown) => {
      if (!abort.signal.aborted) setListError(textOf(failure));
    };
    get<AdminApp[]>(API).then(list => !abort.signal.aborted && setSaved(list), failed);
    get<InstalledApp[]>(`${API}/installed`).then(list => !abort.signal.aborted && setInstalled(list), failed);
    // Only for the note: without the answer there is none.
    get<AdminDevices>('/api/admin/devices').then(
      ({ devices }) => !abort.signal.aborted && setNoneAllowed(!devices.some(d => d.strongActions)),
      () => {},
    );
    return () => abort.abort();
  }, []);

  const shown = ids.join();
  const groups = useMemo(() => {
    const used = new Set(shown.split(','));
    const saved = apps ?? [];
    const others = saved.filter(app => !used.has(app.id));
    // One already added is under Your apps, or in the widget.
    const menu = installed.filter(app => !saved.some(s => s.target.toLowerCase() === app.target.toLowerCase()));
    const list: KeyGroup<DataChoice>[] = [
      { group: 'Your apps', keys: others.map(app => ({ key: app.id, label: app.name })) },
      { group: 'Start menu', keys: menu.map(app => ({ key: START_MENU + app.target, label: app.name })) },
    ];
    return list.filter(g => g.keys.length > 0);
  }, [apps, installed, shown]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(textOf(failure));
    } finally {
      setBusy(false);
    }
  }

  /** Puts the app on the PC's list, unless it is there, and in the widget. */
  const add = (body: { target: string; name?: string }) =>
    run(async () => {
      const added = await adminFetch<AdminApp>(API, { method: 'POST', json: body });
      setSaved(list => [...(list ?? []).filter(app => app.id !== added.id), added]);
      setTarget('');
      if (!ids.includes(added.id)) onChange(setApps(widget, [...ids, added.id]));
    });

  function pick(key: string) {
    if (key === '' || busy) return;
    if (!key.startsWith(START_MENU)) return onChange(setApps(widget, [...ids, key]));
    const chosen = installed.find(app => START_MENU + app.target === key);
    if (chosen) void add({ target: chosen.target, name: chosen.name });
  }

  function addTyped(event: FormEvent) {
    event.preventDefault();
    if (target.trim() !== '' && !busy && !full) void add({ target: target.trim() });
  }

  const change = (app: AdminApp, name: string, args: string) =>
    run(async () => {
      const changed = await adminFetch<AdminApp>(`${API}/${encodeURIComponent(app.id)}`, { method: 'PUT', json: { name, arguments: args } });
      setSaved(list => list?.map(a => (a.id === changed.id ? changed : a)));
      setEditing(undefined);
    });

  function forget(app: AdminApp) {
    if (!window.confirm(`Remove "${app.name}" from your apps? No device can open it any more, and it disappears from every widget.`)) return;
    void run(async () => {
      await adminFetch(`${API}/${encodeURIComponent(app.id)}`, { method: 'DELETE' });
      setSaved(list => list?.filter(a => a.id !== app.id));
      if (ids.includes(app.id)) onChange(setApps(widget, ids.filter(id => id !== app.id)));
    });
  }

  /** One place up, changing places with the one there. */
  function up(i: number) {
    const next = [...ids];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(setApps(widget, next));
  }

  return (
    <>
      <Field label="Apps" group>
        {/* Before the list: with it the picker is at the right of the label, as in the other fields. */}
        {!full && (groups.length > 0 || ids.length === 0) && (
          <DataPicker value="" groups={groups} empty={ids.length > 0 ? 'Add another…' : 'Choose…'} invalid={ids.length === 0} onPick={pick} />
        )}
        {ids.length > 0 && (
          <ul className="source-list">
            {ids.map((id, i) => {
              const app = apps?.find(a => a.id === id);
              // Removed, or the dashboard came from another PC.
              const name = app?.name ?? (apps ? 'Not in your apps' : '…');
              return (
                <li key={id} className="app-item">
                  {app && <AppPicture key={app.icon} app={app} />}
                  <span className={app ? 'ellipsis' : 'ellipsis muted'} title={app?.kind === 'startMenu' ? undefined : app?.target}>
                    {name}
                    {app?.missing && <span className="field-error"> Not on this PC any more</span>}
                  </span>
                  {i > 0 && <IconButton label={`Move ${name} up`} title="Move up" path="M12 19V5M6 11l6-6l6 6" onClick={() => up(i)} />}
                  {app && (
                    <IconButton
                      label={`Change ${name}`}
                      title={app.takesArguments ? 'Name and arguments' : 'Name'}
                      path="M4 20h4L19 9l-4-4L4 16z M13 7l4 4"
                      onClick={() => setEditing(editing === id ? undefined : id)}
                    />
                  )}
                  <IconButton
                    label={`Take ${name} out of this widget`}
                    title="Take out of this widget; it stays in your apps"
                    path="M6 6l12 12M18 6L6 18"
                    danger
                    onClick={() => onChange(setApps(widget, ids.filter(other => other !== id)))}
                  />
                  {app && editing === id && <AppForm app={app} busy={busy} onSave={(next, args) => void change(app, next, args)} />}
                </li>
              );
            })}
          </ul>
        )}
        {full && <span className="muted small">{MAX_WIDGET_APPS} apps are the most one widget can have.</span>}
        {ids.length > 1 && <span className="muted small">A card too small for all of them shows the first ones.</span>}
        {noneAllowed && <span className="warning-text small">No device may open apps yet: allow yours in the panel under Devices, with Open apps.</span>}
      </Field>
      {listError && <p className="field-error">{listError}</p>}
      <Field label="Add by file or address" group>
        <form className="source-add" onSubmit={addTyped}>
          <input
            className="input"
            value={target}
            placeholder="C:\…\app.exe, a file or a web page"
            aria-label="Full path of a program, a file or a folder on this PC, or the address of a web page"
            maxLength={2000}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            disabled={full}
            onChange={event => {
              setTarget(event.target.value);
              setError(undefined);
            }}
          />
          <button type="submit" className="ghost" disabled={busy || full || target.trim() === ''}>
            {busy ? 'Wait…' : 'Add'}
          </button>
        </form>
        {error && (
          <span className="field-error" role="status">
            {error}
          </span>
        )}
        <div className="muted small source-text">
          For what is not in the Start menu: the full path of a program, a shortcut, a script or any other file or folder on this PC (in Explorer: right click, Copy as path), or the address of a web page. It
          opens as with a double click. A program or a batch file added by its path can start with arguments: the pencil next to it. Devices can open only what is on this list.
        </div>
        {apps && apps.length > 0 && (
          <details className="source-list source-manage">
            <summary className="muted small">Your apps ({apps.length})</summary>
            <ul className="source-list">
              {apps.map(app => (
                <li key={app.id}>
                  <span className="ellipsis small" title={app.kind === 'startMenu' ? undefined : app.target}>
                    {app.name}
                  </span>
                  <button type="button" className="link small" disabled={busy} aria-label={`Remove ${app.name} from your apps`} onClick={() => forget(app)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Field>
    </>
  );
}

/** The app's icon as the widget shows it: its own, or the first letter of its name. */
function AppPicture({ app }: { app: AdminApp }) {
  const [failed, setFailed] = useState(false);
  if (app.icon && !failed) return <img className="app-picture" src={`/api/apps/icon/${encodeURIComponent(app.icon)}`} alt="" onError={() => setFailed(true)} />;
  return (
    <span className="app-picture" style={{ color: `var(--${tileColor(app.id)})` }} aria-hidden>
      {letterOf(app.name)}
    </span>
  );
}

function IconButton({ label, title, path, danger, onClick }: { label: string; title: string; path: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={danger ? 'icon-button danger-icon' : 'icon-button'} aria-label={label} title={title} onClick={onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  );
}

/** The name of an app, the same in every widget, and the arguments of a program added by its file. */
function AppForm({ app, busy, onSave }: { app: AdminApp; busy: boolean; onSave: (name: string, args: string) => void }) {
  const [name, setName] = useState(app.name);
  const [args, setArgs] = useState(app.arguments ?? '');
  return (
    <form
      className="app-form"
      onSubmit={event => {
        event.preventDefault();
        if (name.trim() !== '' && !busy) onSave(name.trim(), args.trim());
      }}>
      <input className="input" value={name} maxLength={64} placeholder="Name" aria-label={`Name of ${app.name}`} autoFocus onChange={event => setName(event.target.value)} />
      {app.takesArguments && (
        <input
          className="input"
          value={args}
          maxLength={1000}
          placeholder="Arguments (none)"
          aria-label={`Arguments of ${app.name}`}
          title="With arguments the program starts anew at every tap, and the widget does not show whether it runs."
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          onChange={event => setArgs(event.target.value)}
        />
      )}
      <button type="submit" className="ghost" disabled={busy || name.trim() === ''}>
        Save
      </button>
    </form>
  );
}
