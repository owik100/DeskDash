import type { JsonValue } from './protocol/types';

// Small pure helpers of the widgets. No React here: tested under Node (widget-logic.test.ts).

/** A number for display: at most `precision` decimals (1 when unknown), none for whole numbers. */
export function formatNumber(value: number, precision?: number): string {
  const decimals = Math.min(precision ?? 1, 2);
  return Number.isInteger(value) ? String(value) : value.toFixed(decimals).replace(/\.0+$/, '');
}

/** An item of a list a "select" widget offers: { id, name } from the server, or a plain string or number. */
export interface Option {
  id: string;
  label: string;
}

/** Reads one option: { id, name } (or { value, label }), or a plain string or number; null when it is neither. */
export function toOption(value: JsonValue): Option | null {
  if (typeof value === 'string' || typeof value === 'number') return { id: String(value), label: String(value) };
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const id = value.id ?? value.value;
    const label = value.name ?? value.label ?? id;
    if ((typeof id === 'string' || typeof id === 'number') && (typeof label === 'string' || typeof label === 'number')) {
      return { id: String(id), label: String(label) };
    }
  }
  return null;
}

/** The options of a list value; anything that is not an option is left out. */
export function toOptions(value: JsonValue | undefined): Option[] {
  return Array.isArray(value) ? value.map(toOption).filter((o): o is Option => o !== null) : [];
}

/** A slider position (0-1 along the track) as a value: between min and max, on a multiple of step from min. */
export function sliderValue(share: number, min: number, max: number, step: number): number {
  const clamped = Math.min(1, Math.max(0, share));
  if (clamped === 1) return max; // the end of the track is the maximum, also when the step does not divide the range
  const raw = min + clamped * (max - min);
  const stepped = step > 0 ? min + Math.round((raw - min) / step) * step : raw;
  // Rounding away float noise (0.1 + 0.2), then keeping inside the range (a step that does not divide it).
  return Math.min(max, Math.max(min, Math.round(stepped * 1e6) / 1e6));
}

/** A chart range around the readings, with some room above and below, for values without fixed bounds. */
export function autoRange(values: readonly number[], minSpan = 4): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 100 };
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < minSpan) {
    const middle = (high + low) / 2;
    low = middle - minSpan / 2;
    high = middle + minSpan / 2;
  }
  const room = (high - low) * 0.15;
  return { min: low - room, max: high + room };
}

export interface Throttled<T> {
  (value: T): void;
  /** Sends what is still waiting, now. */
  flush(): void;
  /** Drops what is still waiting. */
  cancel(): void;
}

/**
 * Calls `send` at most once per `ms`: the first value at once, then the newest one at the end of each interval
 * (values in between are dropped). For a slider: the PC follows the finger without a request per pixel.
 */
export function throttle<T>(send: (value: T) => void, ms: number): Throttled<T> {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { value: T } | undefined;

  const run = (value: T) => {
    last = Date.now();
    send(value);
  };
  const fire = () => {
    timer = undefined;
    const next = waiting;
    waiting = undefined;
    if (next) run(next.value);
  };

  const call = ((value: T) => {
    const wait = ms - (Date.now() - last);
    if (wait <= 0 && timer === undefined) {
      run(value);
      return;
    }
    waiting = { value };
    if (timer === undefined) timer = setTimeout(fire, Math.max(0, wait));
  }) as Throttled<T>;

  call.flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    fire();
  };
  call.cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    waiting = undefined;
  };
  return call;
}
