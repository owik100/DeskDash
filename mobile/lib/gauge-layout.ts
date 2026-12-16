/**
 * Where a gauge puts its ring and its chart of the last minute in the room inside the card. The ring is as big as
 * the room allows. The chart goes under the ring; in a wide cell it goes beside it when that leaves a bigger ring.
 * Under the chart goes a line with the lowest and highest reading when it fits without taking much of the ring.
 * The chart is left out only when the ring would get too small for it. The extra data goes under the chart beside the
 * ring; else in a column beside the ring, in the room a wide but low card (2 × 2) leaves there; else in a line at the
 * bottom of the card (DETAILS_HEIGHT), when the ring keeps most of its size. No React here: tested under Node.
 */

export interface GaugeLayout {
  /** Diameter of the ring in px. */
  ring: number;
  chart: 'none' | 'under' | 'beside';
  /** Size of the chart itself in px (0 × 0 without one); beside the ring, with its min/max line, as high as the ring. */
  chartWidth: number;
  chartHeight: number;
  /** The min/max line under the chart (FOOTER_HEIGHT more). */
  footer: boolean;
  /**
   * The extra data: in a line under the chart beside the ring ("column"), in a column beside the ring ("side"), in a
   * line across the bottom of the card, or none.
   */
  details: 'none' | 'column' | 'side' | 'bottom';
  /** Width of the column beside the ring (0 unless "side"); it stands SIDE_GAP right of the ring. */
  sideWidth: number;
  /** Beside the ring: each extra data a label over its value (true), or both in one line. */
  sideStacked: boolean;
}

import { DETAILS_FROM, DETAILS_HEIGHT } from './widget-logic.ts';

export const MIN_RING = 24;
export const MAX_RING = 200;
/** Height of the chart under the ring, and the space between them. */
export const CHART_UNDER_HEIGHT = 24;
export const CHART_UNDER_GAP = 3;
/** Space between the ring and a chart beside it, and the least width of such a chart. */
export const CHART_BESIDE_GAP = 12;
export const MIN_CHART_BESIDE = 150;
/** The min/max line: its height (with the space above it) and the least chart width it fits under. */
export const FOOTER_HEIGHT = 18;
export const FOOTER_FROM = 120;
/** The min/max line under a chart under the ring is shown when the ring keeps at least this part of its size. */
const KEEP_WITH_FOOTER = 0.85;
/**
 * The least ring a chart is shown with. Otherwise the chart is shown whenever its option is on, even if it costs the
 * ring some size: a 2 × 2 gauge keeps its chart (user's decision 2026-12-05).
 */
export const RING_WITH_CHART = 48;

const clamp = (size: number) => Math.floor(Math.max(MIN_RING, Math.min(MAX_RING, size)));
const none: Omit<GaugeLayout, 'ring'> = {
  chart: 'none',
  chartWidth: 0,
  chartHeight: 0,
  footer: false,
  details: 'none',
  sideWidth: 0,
  sideStacked: false,
};
/** The column of extra data beside the ring: space before it, its least and greatest width, and one line of it. */
export const SIDE_GAP = 10;
const MIN_SIDE = 44;
const MAX_SIDE = 120;
export const SIDE_LINE = 14;
/** Space between two extra data in the column. */
export const SIDE_ROW_GAP = 4;

/** Height of the column: each extra data one line, or two when stacked (label over value), with the space between. */
const sideHeight = (details: number, stacked: boolean) => details * (stacked ? 2 : 1) * SIDE_LINE + (details - 1) * SIDE_ROW_GAP;
/** The line of extra data at the bottom is shown when the ring keeps at least this part of its size. */
const KEEP_WITH_DETAILS = 0.85;
/** Beside the ring the chart keeps at least this height (px) above the min/max line and the extra data. */
const MIN_CHART_BESIDE_HEIGHT = 40;

/**
 * @param width, height The room inside the card (cardInner).
 * @param details How many extra data the widget shows (0–2).
 */
export function gaugeLayout(width: number, height: number, withChart: boolean, details = 0): GaugeLayout {
  const base = arrange(width, height, withChart);
  if (details === 0 || width < DETAILS_FROM) return base;
  if (base.chart === 'beside' && base.chartHeight - DETAILS_HEIGHT >= MIN_CHART_BESIDE_HEIGHT) {
    return { ...base, chartHeight: base.chartHeight - DETAILS_HEIGHT, details: 'column' };
  }
  // Beside the ring, in the room a low card leaves there: the ring and the chart keep their size.
  const beside = besideRing(base, width, details);
  if (beside && beside.ring === base.ring) return beside;
  // Else beside a ring a little smaller, or in a line at the bottom: whichever keeps the bigger ring, most of its size.
  const lower = arrange(width, height - DETAILS_HEIGHT, withChart);
  const keepsChart = base.chart === 'none' || lower.chart !== 'none';
  const bottom = keepsChart && lower.ring >= KEEP_WITH_DETAILS * base.ring ? { ...lower, details: 'bottom' as const } : undefined;
  const best = [beside, bottom].filter((o): o is GaugeLayout => o !== undefined).sort((a, b) => b.ring - a.ring)[0];
  return best ?? base;
}

/**
 * The extra data in a column beside the ring: at the ring's size when the room is there, else beside a ring made
 * smaller for it, while it keeps most of its size; undefined when it does not fit (a chart beside, too low a ring).
 */
function besideRing(base: GaugeLayout, width: number, details: number): GaugeLayout | undefined {
  if (base.chart === 'beside') return undefined;
  const ring = Math.min(base.ring, width - SIDE_GAP - MIN_SIDE);
  if (ring < KEEP_WITH_DETAILS * base.ring || sideHeight(details, false) > ring) return undefined;
  const sideWidth = Math.min(MAX_SIDE, width - ring - SIDE_GAP);
  return { ...base, ring, details: 'side', sideWidth, sideStacked: sideHeight(details, true) <= ring };
}

/** Ring and chart in the room, without the extra data. */
function arrange(width: number, height: number, withChart: boolean): GaugeLayout {
  const alone: GaugeLayout = { ring: clamp(Math.min(width, height)), ...none };
  if (!withChart) return alone;

  const options: GaugeLayout[] = [];
  const underRoom = height - CHART_UNDER_HEIGHT - CHART_UNDER_GAP;
  const under = Math.min(width, underRoom);
  if (under >= RING_WITH_CHART) {
    const withFooter = clamp(Math.min(width, underRoom - FOOTER_HEIGHT));
    const footer = width >= FOOTER_FROM && withFooter >= RING_WITH_CHART && withFooter >= KEEP_WITH_FOOTER * clamp(under);
    options.push({
      ring: footer ? withFooter : clamp(under),
      chart: 'under',
      chartWidth: width,
      chartHeight: CHART_UNDER_HEIGHT,
      footer,
      details: 'none',
      sideWidth: 0,
      sideStacked: false,
    });
  }
  const beside = Math.min(height, width - CHART_BESIDE_GAP - MIN_CHART_BESIDE);
  if (beside >= RING_WITH_CHART) {
    const ring = clamp(beside);
    // As high as the ring (with its min/max line), so both stand side by side in the middle of the room.
    options.push({ ring, chart: 'beside', chartWidth: width - ring - CHART_BESIDE_GAP, chartHeight: ring - FOOTER_HEIGHT, footer: true, details: 'none', sideWidth: 0, sideStacked: false });
  }

  // The bigger ring; on a tie (e.g. both at MAX_RING in a big card) the bigger chart.
  const area = (o: GaugeLayout) => o.chartWidth * o.chartHeight;
  const better = (o: GaugeLayout, b: GaugeLayout) => o.ring > b.ring || (o.ring === b.ring && area(o) > area(b));
  return options.reduce<GaugeLayout | undefined>((b, o) => (!b || better(o, b) ? o : b), undefined) ?? alone;
}
