import type { Dashboard } from '@protocol/types';
import { HeadKinds, findHeadKind } from '@protocol/head-kinds';

import { clockFormatOf } from '../../../../mobile/lib/clock-text.ts';
import { moveHeadWidget, removeHeadWidget, updateHeadWidget } from './model';

/**
 * The side panel of one mini widget in the phone's top bar: its kind (the current one and those not in use yet), the
 * clock's time format, and its place or removal. A kind the app does not know (set by a newer panel) shows as an extra
 * checked option, so it stays visible until another is chosen.
 */
export function HeadWidgetPanel({
  dashboard,
  index,
  onChange,
}: {
  dashboard: Dashboard;
  index: number;
  onChange: (d: Dashboard) => void;
}) {
  const head = dashboard.head ?? [];
  const widget = head[index];
  if (!widget) return null;

  const unknown = !findHeadKind(widget.kind);
  const choices = HeadKinds.filter(k => k.kind === widget.kind || !head.some(w => w.kind === k.kind));
  const format = clockFormatOf(widget.config);

  return (
    <section className="card side-card">
      <h2>Mini widget</h2>
      <p className="muted small">
        Small widgets at the right of the top bar, with data of the device itself, on every page. Up to 4.
      </p>
      <div role="radiogroup" aria-label="Mini widget kind">
        {choices.map(k => (
          <label key={k.kind} className="check">
            <input
              type="radio"
              name="head-kind"
              checked={widget.kind === k.kind}
              onChange={() => onChange(updateHeadWidget(dashboard, index, { kind: k.kind }))}
            />
            <span>
              <span className="strong">{k.name}</span>
              <br />
              <span className="muted small">{k.description}</span>
            </span>
          </label>
        ))}
        {unknown && (
          <label className="check">
            <input type="radio" name="head-kind" checked readOnly />
            <span>
              <span className="strong">Unknown ({widget.kind})</span>
            </span>
          </label>
        )}
      </div>
      {widget.kind === 'clock' && (
        <div role="radiogroup" aria-label="Time format">
          <p className="strong">Time format</p>
          {(['24h', '12h'] as const).map(f => (
            <label key={f} className="check">
              <input
                type="radio"
                name="head-clock-format"
                checked={format === f}
                onChange={() => onChange(updateHeadWidget(dashboard, index, { ...widget, config: { ...widget.config, format: f } }))}
              />
              <span className="strong">{f === '24h' ? '24-hour' : '12-hour'}</span>
            </label>
          ))}
        </div>
      )}
      <div className="page-tools">
        <button
          type="button"
          className="ghost"
          title="Move left"
          disabled={index === 0}
          onClick={() => onChange(moveHeadWidget(dashboard, index, -1))}>
          ◀
        </button>
        <button
          type="button"
          className="ghost"
          title="Move right"
          disabled={index === head.length - 1}
          onClick={() => onChange(moveHeadWidget(dashboard, index, 1))}>
          ▶
        </button>
        <button type="button" className="danger" onClick={() => onChange(removeHeadWidget(dashboard, index))}>
          Remove
        </button>
      </div>
    </section>
  );
}
