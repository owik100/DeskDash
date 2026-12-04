import type { Preset } from './presets';
import type { NewWidget } from './model';

const GROUP_ORDER: Preset['group'][] = ['CPU', 'GPU', 'Memory', 'Audio', 'Other'];

/** The ready-made widgets, by area; a click adds one to the open page at the first free place. */
export function AddWidgetPanel({
  presets,
  error,
  onAdd,
}: {
  presets: Preset[];
  error: string | undefined;
  onAdd: (widget: NewWidget) => void;
}) {
  return (
    <section className="card side-card">
      <h2>Add a widget</h2>
      <p className="muted small">It goes to the first free place on this page. Select a tile to change it.</p>
      {error && <p className="field-error">{error}</p>}
      {presets.length === 0 && <p className="muted">Loading the catalog…</p>}
      {GROUP_ORDER.map(group => {
        const items = presets.filter(p => p.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="preset-group">
            <h3>{group}</h3>
            <ul className="presets">
              {items.map(p => (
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
        );
      })}
    </section>
  );
}
