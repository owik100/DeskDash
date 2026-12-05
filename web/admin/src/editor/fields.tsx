import { useEffect, useState, type ReactNode } from 'react';

import { Palette, type PaletteName } from '@theme';
import { isWidgetColor } from '@protocol/widget-kinds';

import { parseNumber } from '../settings-form';

/** A labelled row of a form; the hint under it explains what an empty field means. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

/**
 * A number typed freely ("2,5" too); the value changes only when the text is a number, empty gives undefined.
 * The text follows the value when it changes from outside (another widget selected, revert).
 */
export function NumberField({
  value,
  onChange,
  placeholder,
  invalid,
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));

  useEffect(() => {
    setText(current => (parseNumber(current) === value ? current : value === undefined ? '' : String(value)));
  }, [value]);

  const parsed = parseNumber(text);
  const bad = text.trim() !== '' && parsed === undefined;

  return (
    <input
      className="input narrow"
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      aria-invalid={bad || invalid}
      onChange={event => {
        setText(event.target.value);
        const next = parseNumber(event.target.value);
        if (event.target.value.trim() === '') onChange(undefined);
        else if (next !== undefined) onChange(next);
      }}
    />
  );
}

const PALETTE = Object.keys(Palette) as PaletteName[];

/**
 * A color: "Default" (what the widget or the theme uses when none is set), one of the app's palette colors (they fit
 * the light and the dark theme) or any #hex.
 */
export function ColorPicker({
  value,
  onChange,
  defaultLabel,
  defaultColor,
}: {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  /** E.g. "Theme" or "Area"; shown on the first swatch. */
  defaultLabel: string;
  /** CSS color of the first swatch. */
  defaultColor: string;
}) {
  const custom = value !== undefined && !PALETTE.includes(value as PaletteName);
  const [hex, setHex] = useState(custom ? value : '');

  useEffect(() => {
    if (value !== undefined && !PALETTE.includes(value as PaletteName)) setHex(value);
  }, [value]);

  return (
    <div className="colors">
      <button
        type="button"
        className={`swatch default${value === undefined ? ' on' : ''}`}
        style={{ background: defaultColor }}
        title={`${defaultLabel} (default)`}
        aria-pressed={value === undefined}
        onClick={() => onChange(undefined)}>
        <span>{defaultLabel}</span>
      </button>
      {PALETTE.map(name => (
        <button
          key={name}
          type="button"
          className={`swatch${value === name ? ' on' : ''}`}
          style={{ background: `var(--${name})` }}
          title={name}
          aria-label={name}
          aria-pressed={value === name}
          onClick={() => onChange(name)}
        />
      ))}
      <input
        type="color"
        className="color-input"
        value={pickerColor(hex)}
        title="Pick an own color"
        aria-label="Pick an own color"
        onChange={event => {
          setHex(event.target.value);
          onChange(event.target.value);
        }}
      />
      <input
        className="input hex"
        value={hex}
        placeholder="#hex"
        aria-label="Own color as #hex"
        aria-invalid={hex !== '' && !isWidgetColor(hex)}
        onChange={event => {
          const text = event.target.value.trim();
          setHex(text);
          if (text === '') {
            if (custom) onChange(undefined);
          } else if (isWidgetColor(text) && text.startsWith('#')) {
            onChange(text);
          }
        }}
      />
    </div>
  );
}

/** The picker knows only #rrggbb: #rgb is spread out, the alpha of #rrggbbaa dropped; grey when there is none. */
function pickerColor(hex: string): string {
  if (/^#[0-9a-f]{3}$/i.test(hex)) return `#${[...hex.slice(1)].map(c => c + c).join('')}`.toLowerCase();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) return hex.slice(0, 7).toLowerCase();
  return '#808080';
}
