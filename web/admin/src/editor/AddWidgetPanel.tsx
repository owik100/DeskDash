import { useState } from 'react';

import { SetupNote } from '../components';
import { AreaIcon } from './icons';
import type { NewWidget } from './model';
import { groupExpanded, searchPresets, type Preset, type PresetSource } from './presets';

const SOURCES: readonly { source: PresetSource; note?: string }[] = [
  { source: 'PC' },
  { source: 'Online', note: 'From the internet' },
  { source: 'Device', note: 'Works without the PC' },
];

/** The headings the user opened, kept while the panel comes and goes (a widget selected and let go) until a reload. */
let opened = new Set<string>();

/**
 * The ready-made widgets by where their data comes from (the PC, the internet, or the device itself) and by area, one line per piece
 * of data, with a search on top ("gpu temp", "volume"). Dragged onto the page it goes there, a click adds it to the open page at the first free place, in the form that usually suits it; the Kind field of the widget changes
 * the form. Enter in the search adds the only one found; Escape clears it. The headings start closed (a click opens one);
 * a search opens all it finds something under.
 */
export function AddWidgetPanel({
  presets,
  catalogLoaded,
  error,
  onAdd,
  onDrag,
}: {
  presets: Preset[];
  /** Whether the catalog came: until then "Loading"; without it (it failed, the editor says why) only the Online and Device widgets. */
  catalogLoaded: 'loading' | 'loaded' | 'failed';
  error: string | undefined;
  onAdd: (widget: NewWidget) => void;
  /** The widget being dragged onto the page; undefined when it is let go. */
  onDrag: (widget: NewWidget | undefined) => void;
}) {
  const [query, setQuery] = useState('');
  // The ready-made widget whose setup steps are open (its badge clicked).
  const [setupOf, setSetupOf] = useState<string>();
  const [open, setOpen] = useState<ReadonlySet<string>>(opened);
  const toggle = (group: string) => {
    const next = new Set(open);
    if (!next.delete(group)) next.add(group);
    opened = next;
    setOpen(next);
  };
  const found = searchPresets(presets, query);

  return (
    <section className="card side-card">
      <h2>Add a widget</h2>
      <p className="muted small">
        Drag one onto the page, or click it to put it in the first free place. Select a tile to change it, e.g. a gauge into a chart (Kind).
      </p>
      {error && <p className="field-error">{error}</p>}
      <input
        className="input preset-search"
        type="search"
        value={query}
        placeholder="Search, e.g. gpu temp"
        aria-label="Search widgets"
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && found.length === 1) onAdd(found[0].widget);
          else if (event.key === 'Escape') setQuery('');
        }}
      />
      {query.trim() !== '' && found.length === 0 && <p className="muted">Nothing matches.</p>}
      {SOURCES.map(({ source, note }) => {
        const ofSource = found.filter(p => p.source === source);
        const noCatalog = source === 'PC' && !presets.some(p => p.source === 'PC');
        if (ofSource.length === 0 && !noCatalog) return null;
        const groups = [...new Set(ofSource.map(p => p.group))];
        return (
          <div key={source} className="preset-source">
            <div className="preset-source-name">
              {source}
              {note && <span className="preset-source-note">{note}</span>}
            </div>
            {noCatalog && (
              <p className="muted">
                {catalogLoaded === 'loading'
                  ? 'Loading the catalog…'
                  : catalogLoaded === 'failed'
                    ? "The catalog of the PC's data did not load (see above)."
                    : 'The server offers no data to show yet.'}
              </p>
            )}
            {groups.map(group => {
              const expanded = groupExpanded(group, query, open);
              const items = ofSource.filter(p => p.group === group);
              return (
                <div key={group} className="preset-group">
                  <h3>
                    <button
                      type="button"
                      className="preset-heading"
                      aria-expanded={expanded}
                      disabled={query.trim() !== ''}
                      onClick={() => toggle(group)}>
                      <AreaIcon group={group} />
                      <span className="preset-heading-name">{group}</span>
                      <span className="preset-count">{items.length}</span>
                      <svg
                        className="chevron"
                        viewBox="0 0 24 24"
                        width={14}
                        height={14}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden>
                        <path d="M9 6l6 6l-6 6" />
                      </svg>
                    </button>
                  </h3>
                  {expanded && (
                    <ul className="presets">
                      {items.map(p => (
                        <li key={p.id}>
                          <div className="preset-row">
                            <button
                              type="button"
                              className="preset"
                              title={p.description}
                              onClick={() => onAdd(p.widget)}
                              draggable
                              onDragStart={event => {
                                event.dataTransfer.effectAllowed = 'copy';
                                // Without data Firefox drags nothing.
                                event.dataTransfer.setData('text/plain', p.label);
                                onDrag(p.widget);
                              }}
                              onDragEnd={() => onDrag(undefined)}>
                              <span className="preset-label">{p.label}</span>
                              {p.state === 'unsupported' && (
                                <span className="badge unsupported" title={p.reason}>
                                  Not on this PC
                                </span>
                              )}
                            </button>
                            {p.state === 'needsSetup' && (
                              <button
                                type="button"
                                className="badge needsSetup badge-button"
                                title="How to set it up"
                                aria-expanded={setupOf === p.id}
                                onClick={() => setSetupOf(current => (current === p.id ? undefined : p.id))}>
                                Needs setup
                              </button>
                            )}
                          </div>
                          {setupOf === p.id && <SetupNote reason={p.reason} steps={p.steps} open />}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
