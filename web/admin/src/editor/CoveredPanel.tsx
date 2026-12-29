import type { Dashboard } from '@protocol/types';

import { MAX_COVERED_BOTTOM, MAX_COVERED_PLACES, coveredPlaces } from '../../../../mobile/lib/covered-bottom.ts';
import { Field } from './fields';
import { addCovered, coverBottom, coverFrom, coverTo, removeCovered } from './model';

/**
 * The side panel of what hides the bottom of the screen, the edge of a stand or its feet: how high it reaches, and once
 * it does, the places, each from where to where. Nothing is drawn there, on the device and in the preview.
 */
export function CoveredPanel({ dashboard, onEdit }: { dashboard: Dashboard; onEdit: (change: (d: Dashboard) => Dashboard) => void }) {
  const height = dashboard.coveredBottom ?? 0;
  const places = coveredPlaces(dashboard);
  return (
    <section className="card side-card covered-panel">
      <h2>Covered by a stand</h2>
      <p className="muted small">A stand can hide the bottom of the screen. Nothing is shown there, on any page.</p>

      <Field label="Height" hint={height === 0 ? 'Move it up until the hatched part is as high as the stand.' : undefined}>
        <span className="covered-row">
          <span className="covered-line">
            <Line max={MAX_COVERED_BOTTOM} to={height} />
            <input
              type="range"
              className="whole"
              min={0}
              max={MAX_COVERED_BOTTOM}
              value={height}
              aria-valuetext={`${height}% of the screen's height`}
              onChange={event => onEdit(d => coverBottom(d, Number(event.target.value)))}
            />
          </span>
          <output>{height}%</output>
        </span>
      </Field>

      {height > 0 && (
        <Field label="Places" group hint="From the left to the right edge of the screen. Widgets beside a place reach the bottom. The arrow keys move an end by 1%.">
          {places.map(({ from, to }, i) => (
            <span key={i} className="covered-row">
              <span className="covered-line">
                <Line max={100} from={from} to={to} />
                {/* Two ends on one line; near the right edge the left one is on top, so neither gets stuck under the other. */}
                <input
                  type="range"
                  style={{ zIndex: from > 50 ? 2 : 1 }}
                  min={0}
                  max={100}
                  value={from}
                  aria-label={`Place ${i + 1}: from`}
                  aria-valuetext={`${from}%`}
                  onChange={event => onEdit(d => coverFrom(d, i, Number(event.target.value)))}
                />
                <input
                  type="range"
                  style={{ zIndex: from > 50 ? 1 : 2 }}
                  min={0}
                  max={100}
                  value={to}
                  aria-label={`Place ${i + 1}: to`}
                  aria-valuetext={`${to}%`}
                  onChange={event => onEdit(d => coverTo(d, i, Number(event.target.value)))}
                />
              </span>
              <output>
                {from}–{to}%
              </output>
              {places.length > 1 && (
                <button type="button" className="ghost quiet" title="Remove this place" aria-label={`Remove place ${i + 1}`} onClick={() => onEdit(d => removeCovered(d, i))}>
                  ×
                </button>
              )}
            </span>
          ))}
          {places.length < MAX_COVERED_PLACES && (
            <button type="button" className="ghost covered-add" title="For a stand with separate feet" onClick={() => onEdit(addCovered)}>
              Add a place
            </button>
          )}
        </Field>
      )}
    </section>
  );
}

/** The track of a slider with its chosen part; the ends are under the middles of the thumbs (16 px, see the CSS). */
function Line({ from = 0, to, max }: { from?: number; to: number; max: number }) {
  const at = (value: number) => `calc(8px + (100% - 16px) * ${value / max})`;
  return (
    <span className="covered-track" aria-hidden>
      <span style={{ left: from === 0 ? 0 : at(from), right: `calc(100% - ${at(to)})` }} />
    </span>
  );
}
