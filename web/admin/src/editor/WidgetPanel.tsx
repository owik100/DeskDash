import type { Catalog, CatalogKey, DashboardWidget, JsonValue, Threshold } from '@protocol/types';
import { findWidgetKind, widgetProblems, type BindSlot, type WidgetOption } from '@protocol/widget-kinds';

import { ColorPicker, Field, NumberField } from './fields';
import { accentOf } from './live';
import { useState } from 'react';

import { kindChoices, setBind, setOption, setTitle, thresholdProblems } from './model';

const STATE_NOTE = { available: '', needsSetup: ' (needs setup)', unsupported: ' (not on this PC)' } as const;

interface Props {
  widget: DashboardWidget;
  catalog: Catalog | undefined;
  /** The thresholds being edited, saved with the dashboard. */
  thresholds: Record<string, Threshold>;
  onChange: (widget: DashboardWidget) => void;
  /** Turns the widget into another kind; returns why it cannot. */
  onKind: (kind: string) => string | undefined;
  onThreshold: (key: string, threshold: Threshold | undefined) => void;
  onRemove: () => void;
}

/**
 * The options of the selected widget, in two parts: this widget's own (saved in the dashboard), and what every
 * widget of its data shares (thresholds, their colors, blinking; saved on the server).
 */
export function WidgetPanel({ widget, catalog, thresholds, onChange, onKind, onThreshold, onRemove }: Props) {
  const kind = findWidgetKind(widget.kind);
  const problems = widgetProblems(widget);
  const valueKey = widget.bind.value;
  const keyInfo = catalog?.keys.find(k => k.key === valueKey);
  const p = widget.position;
  const kinds = kindChoices(widget, key => catalog?.keys.find(k => k.key === key)?.type);
  const [kindError, setKindError] = useState<{ id: string; text: string }>();

  return (
    <>
      <section className="card side-card">
        <h2>This widget</h2>
        {kinds.length > 1 ? (
          <Field label="Kind" hint="The same data shown another way; title, data and colors stay.">
            <select
              className="input"
              value={widget.kind}
              onChange={event => {
                const error = onKind(event.target.value);
                setKindError(error ? { id: widget.id, text: error } : undefined);
              }}>
              {kinds.map(k => (
                <option key={k.kind} value={k.kind}>
                  {k.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="strong">{kind?.name ?? widget.kind}</p>
        )}
        {kindError?.id === widget.id && <p className="field-error">{kindError.text}</p>}
        <p className="muted small">{kind?.description ?? 'A kind this panel does not know; the phone shows a placeholder.'}</p>

        <Field label="Title" hint="Empty: no title on the card; the value gets its room.">
          <input
            className="input"
            value={widget.title ?? ''}
            placeholder="No title"
            maxLength={100}
            onChange={event => onChange(setTitle(widget, event.target.value))}
          />
        </Field>

        {kind?.binds.map(slot => (
          <BindField key={slot.name} slot={slot} widget={widget} catalog={catalog} onChange={onChange} />
        ))}

        {kind?.options.map(option => (
          <OptionField
            key={option.name}
            option={option}
            widget={widget}
            onChange={value => onChange(setOption(widget, option.name, value))}
          />
        ))}

        {p && kind && (
          <p className="muted small">
            Size {p.columnSpan} × {p.rowSpan} cells (at least {kind.minSize.columns} × {kind.minSize.rows}). Drag the
            tile to move it, its corner to resize it.
          </p>
        )}

        {problems.length > 0 && (
          <ul className="problem-list">
            {problems.map(text => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}

        <div className="side-actions">
          <button type="button" className="danger" onClick={onRemove}>
            Remove widget
          </button>
        </div>
      </section>

      {keyInfo?.type === 'number' && valueKey && (
        <ThresholdCard
          dataKey={valueKey}
          info={keyInfo}
          threshold={thresholds[valueKey]}
          onChange={threshold => onThreshold(valueKey, threshold)}
        />
      )}
    </>
  );
}

function BindField({
  slot,
  widget,
  catalog,
  onChange,
}: {
  slot: BindSlot;
  widget: DashboardWidget;
  catalog: Catalog | undefined;
  onChange: (widget: DashboardWidget) => void;
}) {
  const current = widget.bind[slot.name] ?? '';
  const choices =
    slot.target === 'key'
      ? (catalog?.keys ?? []).filter(k => slot.types.includes(k.type)).map(k => ({ id: k.key, label: k.key, state: k.state, description: k.description }))
      : (catalog?.actions ?? [])
          .filter(a => (a.value?.type ?? 'none') === slot.value)
          .map(a => ({ id: a.id, label: a.id, state: a.state, description: a.description }));
  const known = choices.some(c => c.id === current);
  const chosen = choices.find(c => c.id === current);

  return (
    <Field label={slot.label} hint={chosen?.description}>
      <select
        className="input"
        value={current}
        aria-invalid={slot.required && !current}
        onChange={event => onChange(setBind(widget, slot.name, event.target.value || undefined))}>
        <option value="">{slot.required ? 'Choose…' : 'None'}</option>
        {!known && current && <option value={current}>{current} (not in the catalog)</option>}
        {choices.map(c => (
          <option key={c.id} value={c.id}>
            {c.label}
            {STATE_NOTE[c.state]}
          </option>
        ))}
      </select>
    </Field>
  );
}

function OptionField({
  option,
  widget,
  onChange,
}: {
  option: WidgetOption;
  widget: DashboardWidget;
  onChange: (value: JsonValue | undefined) => void;
}) {
  const raw = widget.config?.[option.name];
  const otherwise = option.otherwise ? `Empty: ${option.otherwise.charAt(0).toLowerCase()}${option.otherwise.slice(1)}.` : undefined;

  switch (option.type) {
    case 'color':
      return (
        <Field label={option.label} hint={option.help}>
          <ColorPicker
            value={typeof raw === 'string' ? raw : undefined}
            onChange={onChange}
            defaultLabel="Auto"
            defaultColor={accentOf({ ...widget, config: undefined })}
          />
        </Field>
      );
    case 'number':
      return (
        <Field label={option.label} hint={option.help ?? otherwise}>
          <NumberField
            value={typeof raw === 'number' ? raw : undefined}
            placeholder={option.default !== undefined ? String(option.default) : 'auto'}
            onChange={onChange}
          />
        </Field>
      );
    case 'text':
      return (
        <Field label={option.label} hint={option.help ?? otherwise}>
          <input
            className="input"
            value={typeof raw === 'string' ? raw : ''}
            placeholder={option.default ?? 'auto'}
            maxLength={option.maxLength}
            onChange={event => onChange(event.target.value || undefined)}
          />
        </Field>
      );
    case 'boolean':
      return (
        <label className="check">
          <input
            type="checkbox"
            checked={typeof raw === 'boolean' ? raw : option.default}
            onChange={event => onChange(event.target.checked)}
          />
          <span>
            {option.label}
            {option.help && <span className="muted small block">{option.help}</span>}
          </span>
        </label>
      );
    case 'choice':
      return (
        <Field label={option.label} hint={option.help}>
          <select className="input" value={typeof raw === 'string' ? raw : option.default} onChange={event => onChange(event.target.value)}>
            {option.choices.map(c => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
      );
  }
}

/** Warning and critical of a data key, for every widget that shows it. */
function ThresholdCard({
  dataKey,
  info,
  threshold,
  onChange,
}: {
  dataKey: string;
  info: CatalogKey;
  threshold: Threshold | undefined;
  onChange: (threshold: Threshold | undefined) => void;
}) {
  const unit = info.unit ? ` (${info.unit})` : '';
  const problems = threshold ? thresholdProblems(threshold) : [];

  return (
    <section className="card side-card">
      <h2>Every widget of {dataKey}</h2>
      <p className="muted small">
        Saved on the server with the dashboard. The server marks the value as warning or critical, and every widget
        showing {dataKey} changes the same way.
      </p>

      <label className="check">
        <input
          type="checkbox"
          checked={threshold !== undefined}
          onChange={event => onChange(event.target.checked ? { warning: 80, critical: 95, blink: true } : undefined)}
        />
        <span>Warning and critical</span>
      </label>

      {threshold && (
        <>
          <div className="inline">
            <Field label={`Warning from${unit}`}>
              <NumberField
                value={threshold.warning}
                invalid={problems.length > 0 && threshold.warning > threshold.critical}
                onChange={value => value !== undefined && onChange({ ...threshold, warning: value })}
              />
            </Field>
            <Field label={`Critical from${unit}`}>
              <NumberField
                value={threshold.critical}
                invalid={problems.length > 0 && threshold.warning > threshold.critical}
                onChange={value => value !== undefined && onChange({ ...threshold, critical: value })}
              />
            </Field>
          </div>
          <Field label="Warning color">
            <ColorPicker
              value={threshold.warningColor}
              onChange={color => onChange(withColor(threshold, 'warningColor', color))}
              defaultLabel="Theme"
              defaultColor="var(--warning)"
            />
          </Field>
          <Field label="Critical color">
            <ColorPicker
              value={threshold.criticalColor}
              onChange={color => onChange(withColor(threshold, 'criticalColor', color))}
              defaultLabel="Theme"
              defaultColor="var(--critical)"
            />
          </Field>
          <label className="check">
            <input type="checkbox" checked={threshold.blink} onChange={event => onChange({ ...threshold, blink: event.target.checked })} />
            <span>
              Blink
              <span className="muted small block">Slowly at warning, faster at critical. Phones set to reduce motion only show the frame.</span>
            </span>
          </label>
          {problems.length > 0 && (
            <ul className="problem-list">
              {problems.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function withColor(threshold: Threshold, name: 'warningColor' | 'criticalColor', color: string | undefined): Threshold {
  const next = { ...threshold };
  if (color === undefined) delete next[name];
  else next[name] = color;
  return next;
}
