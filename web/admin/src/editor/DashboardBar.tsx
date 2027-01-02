import { useState } from 'react';

import type { Dashboard } from '@protocol/types';
import { WidgetStyles, widgetStyle } from '@widget-styles';

import type { AdminDashboard } from '../admin-types';
import { Field } from './fields';
import { PROFILES, coveredText, hideTopBar } from './model';

/**
 * Over the phone: which dashboard is edited, then, after a line, how it looks on the device, and a new one at the end.
 * One name on the bar: Rename turns the list into a field, so the two are not taken for each other.
 */
export function DashboardBar({
  dashboards,
  openId,
  isNew,
  draft,
  covered,
  onOpen,
  onNew,
  onEdit,
  onTurn,
  onCovered,
}: {
  dashboards: AdminDashboard[];
  openId: string | undefined;
  isNew: boolean;
  draft: Dashboard | undefined;
  /** The part behind a stand is being edited, beside the phone. */
  covered: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onEdit: (change: (dashboard: Dashboard) => Dashboard) => void;
  onTurn: (profile: string) => void;
  onCovered: () => void;
}) {
  /** The name before renaming, while it is being renamed: Escape and an empty field bring it back. */
  const [before, setBefore] = useState<string>();
  const rename = (name: string) => onEdit(d => ({ ...d, name }));

  return (
    <section className="card editor-bar">
      <Field label="Dashboard" group>
        <div className="editor-bar-name">
          {draft && before !== undefined ? (
            <>
              <input
                className="input"
                aria-label="Dashboard name"
                title="Enter to finish, Esc to cancel"
                autoFocus
                value={draft.name}
                maxLength={100}
                aria-invalid={!draft.name.trim()}
                onFocus={event => event.target.select()}
                onChange={event => rename(event.target.value)}
                onBlur={() => {
                  if (!draft.name.trim()) rename(before);
                  setBefore(undefined);
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') {
                    rename(before);
                    setBefore(undefined);
                  }
                }}
              />
              {/* A click takes the focus from the field, which is what ends it. */}
              <button type="button" className="ghost">
                Done
              </button>
            </>
          ) : (
            <>
              <select className="input" aria-label="Dashboard" value={isNew ? '' : (openId ?? '')} onChange={event => onOpen(event.target.value)}>
                {isNew && <option value="">{draft?.name} (new, not saved)</option>}
                {dashboards.map(d => (
                  <option key={d.id} value={d.id}>
                    {!isNew && d.id === draft?.id ? draft.name : d.name}
                  </option>
                ))}
              </select>
              {draft && (
                <button type="button" className="ghost" onClick={() => setBefore(draft.name)}>
                  Rename
                </button>
              )}
            </>
          )}
        </div>
      </Field>

      {draft && (
        <div className="editor-bar-look">
          <Field label="Screen">
            <select className="input" value={draft.profile} onChange={event => onTurn(event.target.value)}>
              {PROFILES.map(p => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          {/* How the widgets look, on the device and in the preview (mobile/constants/widget-styles.ts). */}
          <Field label="Widget style">
            <select className="input" value={widgetStyle(draft.style).id} onChange={event => onEdit(d => ({ ...d, style: event.target.value }))}>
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
                onEdit(d => hideTopBar(d, hide));
              }}>
              <option value="shown">Always shown</option>
              <option value="hidden">Hidden until tapped</option>
            </select>
          </Field>
          {/* Opens beside the phone, where a widget's options do. */}
          <Field label="Covered by a stand" group>
            <button type="button" className="input covered-open" aria-expanded={covered} title="The part of the screen a stand hides at the bottom" onClick={onCovered}>
              {coveredText(draft)}
            </button>
          </Field>
        </div>
      )}

      <button type="button" className="ghost editor-bar-new" onClick={onNew}>
        + New dashboard
      </button>
    </section>
  );
}
