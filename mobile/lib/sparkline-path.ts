import type { HistoryPoint } from './protocol/client';

// No React here: tested under Node (sparkline-path.test.ts).

export interface SparklineOptions {
  width: number;
  height: number;
  /** Values mapped to the bottom and the top; outside values are clamped. */
  min: number;
  max: number;
  /** Seconds shown, ending at the newest reading. */
  window: number;
  /** A pause between readings longer than this (seconds) breaks the line instead of joining across it. */
  maxGap: number;
  /** Room kept at the top and bottom for the stroke, in px. */
  inset?: number;
}

export interface SparklinePaths {
  /** The line, as SVG path data; '' when there is nothing to draw. */
  line: string;
  /** The area under the line down to the bottom, for the gradient. */
  area: string;
}

/** The height (px from the top) of a value in the chart; values outside min–max stay at the edge. */
export function valueY(value: number, o: Pick<SparklineOptions, 'height' | 'min' | 'max' | 'inset'>): number {
  const inset = o.inset ?? 1;
  const share = Math.min(1, Math.max(0, (value - o.min) / (o.max - o.min || 1)));
  return inset + (1 - share) * (o.height - 2 * inset);
}

/**
 * SVG paths of a small chart of readings over time: x by the server time of each reading, so a pause (app in the
 * background, server restart) shows as a gap and not as a straight line.
 */
export function sparklinePaths(points: readonly HistoryPoint[], o: SparklineOptions): SparklinePaths {
  if (points.length === 0 || o.width <= 0 || o.height <= 0) return { line: '', area: '' };

  const end = points[points.length - 1].t;
  const start = end - o.window;
  const x = (t: number) => ((t - start) / o.window) * o.width;
  const y = (v: number) => valueY(v, o);
  const n = (value: number) => Math.round(value * 10) / 10;

  // Runs of readings without a long pause; each becomes its own piece of line and area.
  const runs: HistoryPoint[][] = [];
  for (const point of points) {
    if (point.t < start) continue;
    const run = runs[runs.length - 1];
    if (run && point.t - run[run.length - 1].t <= o.maxGap) run.push(point);
    else runs.push([point]);
  }

  let line = '';
  let area = '';
  for (const run of runs) {
    if (run.length < 2) continue; // one reading alone is not a line
    const coords = run.map(p => `${n(x(p.t))},${n(y(p.v))}`);
    line += `M${coords.join('L')}`;
    area += `M${n(x(run[0].t))},${o.height}L${coords.join('L')}L${n(x(run[run.length - 1].t))},${o.height}Z`;
  }
  return { line, area };
}
