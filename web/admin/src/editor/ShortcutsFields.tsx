import { useEffect, useMemo, useState } from 'react';

import type { DashboardWidget } from '@protocol/types';

import { MAX_WIDGET_APPS } from '../../../../mobile/lib/apps/apps.ts';
import { SHORTCUT_ICONS, shortcutIconPath } from '../../../../mobile/lib/shortcuts/icons.ts';
import { KEY_GROUPS, MODIFIERS, keyLabel, keysText, pressedChord, readChord, writeChord } from '../../../../mobile/lib/shortcuts/keys.ts';
import { READY_SHORTCUTS, type Shortcut } from '../../../../mobile/lib/shortcuts/shortcuts.ts';
import type { AdminDevices, AdminShortcut } from '../admin-types';
import { adminFetch } from '../api';
import { IconButton } from './AppsFields';
import { DataPicker, type DataChoice } from './DataPicker';
import { Field } from './fields';
import { itemIdsOf, setItems } from './model';
import type { KeyGroup } from './presets';

const API = '/api/admin/shortcuts';
const textOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** Before the place of a ready-made shortcut in the picker, whose other choices are ids. */
const READY = 'ready:';
const READY_ALL = READY_SHORTCUTS.flatMap(g => g.shortcuts);
const NEW: Shortcut = { name: '', keys: '', icon: null };
const same = (a: { name: string; keys: string }, b: { name: string; keys: string }) => a.name === b.name && a.keys === b.keys;

/**
 * The shortcuts of a shortcuts widget in the order it shows them: chosen from those added before or the ready-made ones,
 * or a new one by its keys. The server keeps them, so a device sends only which one to press.
 */
export function ShortcutsFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const ids = itemIdsOf(widget, 'shortcuts');
  const [saved, setSaved] = useState<readonly AdminShortcut[]>();
  const [listError, setListError] = useState<string>();
  /** None of the devices may press them: they would only say so. */
  const [noneAllowed, setNoneAllowed] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** Why the shortcut being changed was not. */
  const [formError, setFormError] = useState<string>();
  /** Another number: an empty form for the next one. */
  const [added, setAdded] = useState(0);
  const full = ids.length >= MAX_WIDGET_APPS;

  useEffect(() => {
    const abort = new AbortController();
    const get = <T,>(path: string) => adminFetch<T>(path, { signal: abort.signal });
    get<AdminShortcut[]>(API).then(
      list => !abort.signal.aborted && setSaved(list),
      failure => !abort.signal.aborted && setListError(textOf(failure)),
    );
    // Only for the note: without the answer there is none.
    get<AdminDevices>('/api/admin/devices').then(
      ({ devices }) => !abort.signal.aborted && setNoneAllowed(devices.length > 0 && !devices.some(d => d.strongActions)),
      () => {},
    );
    return () => abort.abort();
  }, []);

  const shown = ids.join();
  const groups = useMemo(() => {
    const used = new Set(shown.split(','));
    const mine = saved ?? [];
    const choice = (key: string, s: { name: string; keys: string }): DataChoice => ({ key, label: s.name, note: ` ${keysText(s.keys)}`, description: keysText(s.keys) });
    const list: KeyGroup<DataChoice>[] = [
      { group: 'Your shortcuts', keys: mine.filter(s => !used.has(s.id)).map(s => choice(s.id, s)) },
      // One already added is under Your shortcuts, or in the widget.
      ...READY_SHORTCUTS.map(g => ({
        group: g.group,
        keys: g.shortcuts.filter(r => !mine.some(s => same(s, r))).map(r => choice(READY + READY_ALL.indexOf(r), r)),
      })),
    ];
    return list.filter(g => g.keys.length > 0);
  }, [saved, shown]);

  async function run(work: () => Promise<void>, say = setError) {
    setBusy(true);
    say(undefined);
    try {
      await work();
    } catch (failure) {
      say(textOf(failure));
    } finally {
      setBusy(false);
    }
  }

  /** Puts the shortcut on the PC's list, unless it is there, and in the widget. */
  const add = (shortcut: Shortcut, then?: () => void) =>
    run(async () => {
      const one = await adminFetch<AdminShortcut>(API, { method: 'POST', json: shortcut });
      setSaved(list => [...(list ?? []).filter(s => s.id !== one.id), one]);
      if (!ids.includes(one.id)) onChange(setItems(widget, 'shortcuts', [...ids, one.id]));
      then?.();
    });

  function pick(key: string) {
    if (key === '' || busy) return;
    if (key.startsWith(READY)) void add(READY_ALL[Number(key.slice(READY.length))]);
    else onChange(setItems(widget, 'shortcuts', [...ids, key]));
  }

  const change = (id: string, next: Shortcut) =>
    run(async () => {
      const changed = await adminFetch<AdminShortcut>(`${API}/${encodeURIComponent(id)}`, { method: 'PUT', json: next });
      setSaved(list => list?.map(s => (s.id === id ? changed : s)));
      setEditing(undefined);
    }, setFormError);

  function forget(shortcut: AdminShortcut) {
    if (!window.confirm(`Remove "${shortcut.name}" from your shortcuts? No device can press it any more, and it disappears from every widget.`)) return;
    void run(async () => {
      await adminFetch(`${API}/${encodeURIComponent(shortcut.id)}`, { method: 'DELETE' });
      setSaved(list => list?.filter(s => s.id !== shortcut.id));
      if (ids.includes(shortcut.id)) onChange(setItems(widget, 'shortcuts', ids.filter(id => id !== shortcut.id)));
    });
  }

  /** One place up, changing places with the one there. */
  function up(i: number) {
    const next = [...ids];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(setItems(widget, 'shortcuts', next));
  }

  return (
    <>
      <Field label="Shortcuts" group>
        {!full && <DataPicker value="" groups={groups} empty={ids.length > 0 ? 'Add another…' : 'Choose…'} invalid={ids.length === 0} onPick={pick} />}
        {ids.length > 0 && (
          <ul className="source-list">
            {ids.map((id, i) => {
              const shortcut = saved?.find(s => s.id === id);
              // Removed, or the dashboard came from another PC.
              const name = shortcut?.name ?? (saved ? 'Not in your shortcuts' : '…');
              return (
                <li key={id} className="app-item">
                  {shortcut && <ShortcutPicture shortcut={shortcut} />}
                  <span className={shortcut ? 'ellipsis' : 'ellipsis muted'}>
                    {name}
                    {shortcut && <span className="muted small"> {keysText(shortcut.keys)}</span>}
                  </span>
                  {i > 0 && <IconButton label={`Move ${name} up`} title="Move up" path="M12 19V5M6 11l6-6l6 6" onClick={() => up(i)} />}
                  {shortcut && (
                    <IconButton
                      label={`Change ${name}`}
                      title="Name, keys and icon"
                      path="M4 20h4L19 9l-4-4L4 16z M13 7l4 4"
                      onClick={() => {
                        setFormError(undefined);
                        setEditing(editing === id ? undefined : id);
                      }}
                    />
                  )}
                  <IconButton
                    label={`Take ${name} out of this widget`}
                    title="Take out of this widget; it stays in your shortcuts"
                    path="M6 6l12 12M18 6L6 18"
                    danger
                    onClick={() => onChange(setItems(widget, 'shortcuts', ids.filter(other => other !== id)))}
                  />
                  {shortcut && editing === id && (
                    <ShortcutForm start={{ ...shortcut, icon: shortcut.icon ?? null }} submit="Save" busy={busy} error={formError} onSave={next => void change(id, next)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {full && <span className="muted small">{MAX_WIDGET_APPS} shortcuts are the most one widget can have.</span>}
        {ids.length > 1 && <span className="muted small">A card too small for all of them shows the first ones.</span>}
        {noneAllowed && <span className="warning-text small">None of your devices may press shortcuts: turn on Apps, shortcuts and OBS in Devices → Permissions.</span>}
      </Field>
      {listError && <p className="field-error">{listError}</p>}
      <Field label="Add your own" group>
        <ShortcutForm key={added} start={NEW} submit="Add" busy={busy} disabled={full} error={error} onSave={next => void add(next, () => setAdded(n => n + 1))} />
        <div className="muted small source-text">
          The window in front on the PC gets the keys. Windows lets DeskDash press none in a window that runs as administrator or while the PC is locked.
        </div>
        {saved && saved.length > 0 && (
          <details className="source-list source-manage">
            <summary className="muted small">Your shortcuts ({saved.length})</summary>
            <ul className="source-list">
              {saved.map(shortcut => (
                <li key={shortcut.id}>
                  <span className="ellipsis small">
                    {shortcut.name} <span className="muted">{keysText(shortcut.keys)}</span>
                  </span>
                  <button type="button" className="link small" disabled={busy} aria-label={`Remove ${shortcut.name} from your shortcuts`} onClick={() => forget(shortcut)}>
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

function IconLines({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  );
}

/** The picture of the shortcut as the widget shows it, or the key itself. */
function ShortcutPicture({ shortcut }: { shortcut: AdminShortcut }) {
  const path = shortcutIconPath(shortcut.icon);
  return (
    <span className="app-picture shortcut-picture" aria-hidden>
      {path ? <IconLines path={path} /> : keyLabel(readChord(shortcut.keys).key)}
    </span>
  );
}

/** The name, the keys and the icon of a shortcut. The keys are pressed in a field, or chosen: a browser keeps some for itself (Ctrl+W, Win+D). */
function ShortcutForm({
  start,
  submit,
  busy,
  disabled = false,
  error,
  onSave,
}: {
  start: Shortcut;
  submit: string;
  busy: boolean;
  disabled?: boolean;
  error: string | undefined;
  onSave: (shortcut: Shortcut) => void;
}) {
  const [name, setName] = useState(start.name);
  const [chord, setChord] = useState(() => readChord(start.keys));
  const [icon, setIcon] = useState(start.icon);
  const ready = chord.key !== '' && !busy && !disabled;
  return (
    <form
      className="app-form"
      onSubmit={event => {
        event.preventDefault();
        if (ready) onSave({ name: name.trim(), keys: writeChord(chord), icon });
      }}>
      <input className="input" value={name} maxLength={64} placeholder="Name" aria-label="Name of the shortcut" disabled={disabled} onChange={event => setName(event.target.value)} />
      <span className="shortcut-caption muted small">Keys to press: click the field and press them, or choose them below it</span>
      <input
        className="input"
        readOnly
        value={keysText(writeChord(chord))}
        placeholder="Click and press the keys"
        aria-label="Keys: press them here, or choose them below"
        disabled={disabled}
        onKeyDown={event => {
          // Tab goes on to the next field, as everywhere; it can be chosen in the list.
          if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return;
          event.preventDefault();
          // Not for the editor's own shortcuts either.
          event.stopPropagation();
          const pressed = pressedChord(event);
          if (pressed) setChord(pressed);
        }}
      />
      <div className="shortcut-keys">
        {MODIFIERS.map(modifier => {
          const on = chord.modifiers.includes(modifier);
          return (
            <button
              key={modifier}
              type="button"
              className={on ? 'shortcut-key on' : 'shortcut-key'}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => setChord({ ...chord, modifiers: on ? chord.modifiers.filter(m => m !== modifier) : [...chord.modifiers, modifier] })}>
              {modifier}
            </button>
          );
        })}
        <select className="input" value={chord.key} aria-label="Key" disabled={disabled} onChange={event => setChord({ ...chord, key: event.target.value })}>
          <option value="">Key…</option>
          {KEY_GROUPS.map(group => (
            <optgroup key={group.name} label={group.name}>
              {group.keys.map(key => (
                <option key={key} value={key}>
                  {keyLabel(key) === key ? key : `${keyLabel(key)}  (${key})`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <span className="shortcut-caption muted small">Icon on the button</span>
      <div className="shortcut-icons" role="group" aria-label="Icon on the button">
        <button type="button" className={icon === null ? 'shortcut-key on' : 'shortcut-key'} aria-pressed={icon === null} disabled={disabled} onClick={() => setIcon(null)}>
          {chord.key === '' ? 'No icon, only the key' : `No icon, only “${keyLabel(chord.key)}”`}
        </button>
        {Object.entries(SHORTCUT_ICONS).map(([id, { label, path }]) => (
          <button key={id} type="button" className={icon === id ? 'shortcut-icon on' : 'shortcut-icon'} aria-pressed={icon === id} aria-label={label} title={label} disabled={disabled} onClick={() => setIcon(id)}>
            <IconLines path={path} />
          </button>
        ))}
      </div>
      <button type="submit" className="ghost" disabled={!ready}>
        {busy ? 'Wait…' : submit}
      </button>
      {error && (
        <span className="field-error" role="status">
          {error}
        </span>
      )}
    </form>
  );
}
