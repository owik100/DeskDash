import { useState } from 'react';

import type { Dashboard } from '@protocol/types';

import { MAX_PAGES, addPage, dropIndex, movePage, removePage, renamePage } from './model';

/**
 * Under the phone: the dashboard's pages in their order, as tabs (a click opens one, a drag moves it, + adds one), and
 * under them what is done to the open one. The open page stays open when pages move around it.
 */
export function PageBar({
  dashboard,
  current,
  disabled,
  onChange,
}: {
  dashboard: Dashboard;
  /** The open page. */
  current: number;
  disabled: boolean;
  /** The dashboard after a change, or the same one, and the page to open. */
  onChange: (dashboard: Dashboard, page: number) => void;
}) {
  const { pages } = dashboard;
  const page = pages[current];
  /** The tab being dragged, and the gap it would go to: 0 before the first page. */
  const [from, setFrom] = useState<number>();
  const [gap, setGap] = useState<number>();
  const full = pages.length >= MAX_PAGES;

  function move(index: number, to: number) {
    const next = movePage(dashboard, index, to);
    onChange(next, next.pages.findIndex(p => p.id === page.id));
  }

  function endDrag() {
    setFrom(undefined);
    setGap(undefined);
  }

  const marked = (i: number) => {
    if (from === undefined || gap === undefined || dropIndex(from, gap) === from) return '';
    return gap === i ? ' drop-before' : gap === pages.length && i === pages.length - 1 ? ' drop-after' : '';
  };

  return (
    <section className="card page-bar" aria-label="Pages">
      <ol
        className="page-list"
        // Also between the tabs and after the last one: it goes where the line is.
        onDragOver={event => {
          if (from !== undefined) event.preventDefault();
        }}
        onDrop={event => {
          if (from === undefined || gap === undefined) return;
          event.preventDefault();
          move(from, dropIndex(from, gap));
          endDrag();
        }}>
        {pages.map((p, i) => (
          <li
            key={p.id}
            className={`page-item${marked(i)}`}
            draggable={!disabled && pages.length > 1}
            onDragStart={event => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', p.name);
              setFrom(i);
            }}
            onDragEnd={endDrag}
            onDragOver={event => {
              if (from === undefined) return;
              event.preventDefault();
              const box = event.currentTarget.getBoundingClientRect();
              setGap(event.clientX < box.left + box.width / 2 ? i : i + 1);
            }}>
            <button
              type="button"
              className={i === current ? 'page-tab on' : 'page-tab'}
              aria-current={i === current ? 'page' : undefined}
              title={pages.length > 1 ? 'Drag to change the order' : undefined}
              disabled={disabled}
              onClick={() => onChange(dashboard, i)}>
              {p.name || '—'}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="page-tab add"
            title={full ? `A dashboard has at most ${MAX_PAGES} pages.` : undefined}
            disabled={disabled || full}
            onClick={() => {
              const result = addPage(dashboard);
              if (result.ok) onChange(result.dashboard, result.dashboard.pages.length - 1);
            }}>
            + Add page
          </button>
        </li>
      </ol>

      <div className="page-tools">
        <label className="page-name">
          <span className="muted small">Page name</span>
          <input
            className="input"
            value={page.name}
            maxLength={100}
            aria-invalid={!page.name.trim()}
            disabled={disabled}
            onChange={event => onChange(renamePage(dashboard, current, event.target.value), current)}
          />
        </label>
        {pages.length > 1 && (
          <>
            <button type="button" className="ghost" disabled={disabled || current === 0} onClick={() => move(current, current - 1)}>
              ← Move left
            </button>
            <button type="button" className="ghost" disabled={disabled || current === pages.length - 1} onClick={() => move(current, current + 1)}>
              Move right →
            </button>
            <button
              type="button"
              className="danger"
              disabled={disabled}
              onClick={() => {
                const count = page.widgets.length;
                if (count > 0 && !window.confirm(`Delete the page "${page.name}" and its ${count === 1 ? 'widget' : `${count} widgets`}?`)) return;
                onChange(removePage(dashboard, current), Math.max(0, current - 1));
              }}>
              Delete page
            </button>
          </>
        )}
      </div>
    </section>
  );
}
