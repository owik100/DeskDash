import { AreaIcon } from './icons';
import type { NewWidget } from './model';
import type { Preset } from './presets';

/**
 * The ready-made widgets by area, one line per piece of data. A click adds it to the open page at the first free
 * place, in the form that usually suits it; the Kind field of the widget changes the form.
 */
export function AddWidgetPanel({
  presets,
  error,
  onAdd,
}: {
  presets: Preset[];
  error: string | undefined;
  onAdd: (widget: NewWidget) => void;
}) {
  const groups = [...new Set(presets.map(p => p.group))];

  return (
    <section className="card side-card">
      <h2>Add a widget</h2>
      <p className="muted small">
        It goes to the first free place on this page. Select a tile to change it, e.g. a gauge into a chart (Kind).
      </p>
      {error && <p className="field-error">{error}</p>}
      {presets.length === 0 && <p className="muted">Loading the catalog…</p>}
      {groups.map(group => (
        <div key={group} className="preset-group">
          <h3>
            <AreaIcon group={group} />
            {group}
          </h3>
          <ul className="presets">
            {presets
              .filter(p => p.group === group)
              .map(p => (
                <li key={p.id}>
                  <button type="button" className="preset" title={p.description} onClick={() => onAdd(p.widget)}>
                    <span className="preset-label">{p.label}</span>
                    {p.state !== 'available' && (
                      <span className={`badge ${p.state}`} title={p.reason}>
                        {p.state === 'needsSetup' ? 'Needs setup' : 'Not on this PC'}
                      </span>
                    )}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
