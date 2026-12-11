import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { searchGroups, type KeyGroup } from './presets';

/** One piece of data in the picker: its key, a note after it ("(needs setup)") and what it is. */
export interface DataChoice {
  key: string;
  note?: string;
  description?: string;
}

/**
 * A dropdown of data keys under their headings, with a search field on top: typing "temp" or "rtx" narrows the list
 * (lib: presets.ts searchGroups). Arrows move, Enter picks, Escape closes.
 */
export function DataPicker({
  value,
  groups,
  empty,
  unknown,
  invalid,
  onPick,
}: {
  /** The chosen key; empty: none. */
  value: string;
  groups: readonly KeyGroup<DataChoice>[];
  /** The text of the empty choice ("None", "Choose…"); without it there is no empty choice. */
  empty?: string;
  /** Shown for a chosen key that is not in the groups (not in the catalog). */
  unknown?: string;
  invalid?: boolean;
  /** The key, or '' for the empty choice. */
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // Where the list shows: fixed to the window and drawn in the page's body, so neither a panel that scrolls on its own
  // nor the save bar cuts it off or covers it.
  const [place, setPlace] = useState<CSSProperties>();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => searchGroups(groups, query), [groups, query]);
  // Every choice in the order shown, the empty one first while nothing is typed: what the arrows move through.
  const flat = useMemo(() => {
    const keys = shown.flatMap(g => g.keys.map(k => k.key));
    return empty !== undefined && query.trim() === '' ? ['', ...keys] : keys;
  }, [shown, empty, query]);

  const chosen = groups.flatMap(g => g.keys).find(k => k.key === value);
  const label = value === '' ? (empty ?? '') : chosen ? `${chosen.key}${chosen.note ?? ''}` : (unknown ?? value);

  // Closes on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !pop.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Under the field, or over it when the window has more room there; again when the page or the panel scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = button.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.max(box.width, 300);
      const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8));
      const below = window.innerHeight - box.bottom;
      setPlace(
        below >= 340 || below >= box.top
          ? { position: 'fixed', top: box.bottom + 4, bottom: 'auto', left, right: 'auto', width, maxHeight: below - 12 }
          : { position: 'fixed', top: 'auto', bottom: window.innerHeight - box.top + 4, left, right: 'auto', width, maxHeight: box.top - 12 },
      );
    };
    measure();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [open]);

  // The active choice stays in view: only the list scrolls, never the panel or the page under it.
  useEffect(() => {
    const box = list.current;
    const item = box?.querySelector<HTMLElement>('[data-active="true"]');
    if (!open || !box || !item) return;
    const top = item.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + item.offsetHeight - box.clientHeight;
  }, [open, active, shown]);

  function show() {
    setQuery('');
    const all = groups.flatMap(g => g.keys.map(k => k.key));
    setActive(Math.max(0, (empty !== undefined ? ['', ...all] : all).indexOf(value)));
    setOpen(true);
  }

  function pick(key: string) {
    setOpen(false);
    button.current?.focus();
    if (key !== value) onPick(key);
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(a => Math.min(flat.length - 1, Math.max(0, a + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (flat[active] !== undefined) pick(flat[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    }
  }

  const option = (key: string, text: string, note?: string) => {
    const index = flat.indexOf(key);
    return (
      <li
        key={key || '(empty)'}
        role="option"
        aria-selected={key === value}
        data-active={index === active}
        className="picker-option"
        onMouseEnter={() => setActive(index)}
        onClick={() => pick(key)}>
        {text}
        {note && <span className="muted">{note}</span>}
      </li>
    );
  };

  return (
    <div className="picker" ref={root}>
      <button
        ref={button}
        type="button"
        className="input picker-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid}
        onClick={() => (open ? setOpen(false) : show())}>
        <span className={value === '' ? 'muted' : undefined}>{label}</span>
        <span className="muted" aria-hidden>
          ▾
        </span>
      </button>
      {open &&
        createPortal(
          // React passes its events on to the field's <label>: a click here must not go on to the button and close the list.
          <div className="picker-pop" ref={pop} style={place} onClick={event => event.preventDefault()}>
            <input
              className="input"
              autoFocus
              value={query}
              placeholder="Search…"
              aria-label="Search data"
              onChange={event => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
            />
            <ul className="picker-list" role="listbox" ref={list}>
              {empty !== undefined && query.trim() === '' && option('', empty)}
              {unknown && value && !chosen && query.trim() === '' && (
                <li className="picker-option muted" aria-disabled>
                  {unknown}
                </li>
              )}
              {shown.map(g => (
                <li key={g.group} role="presentation">
                  <div className="picker-group">{g.group}</div>
                  <ul role="group" aria-label={g.group}>
                    {g.keys.map(k => option(k.key, k.key, k.note))}
                  </ul>
                </li>
              ))}
              {flat.length === 0 && <li className="picker-option muted">Nothing matches.</li>}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
