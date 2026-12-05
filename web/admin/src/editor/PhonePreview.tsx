import { memo, useMemo } from 'react';
import ReactGridLayout, { noCompactor, type Compactor, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';

import type { CatalogKey, Dashboard, DashboardWidget, DataValue } from '@protocol/types';
import { findWidgetKind, optionString, widgetProblems } from '@protocol/widget-kinds';

import { formatNumber, toOption, widgetTitle } from '../../../../mobile/lib/widget-logic.ts';
import { gridOf } from './model';
import { accentOf, statusOf, useLiveValue } from './live';

/** Screen widths in the editor; cells keep about the proportions they have on a phone (85 × 68 px upright). */
const SCREEN = { portrait: { width: 380, cellRatio: 0.8 }, landscape: { width: 800, cellRatio: 0.72 } };
const PADDING = 12;
const GAP = 8;

/** Widgets stay where they are put; moving onto another one is refused (no pushing), as the phone has no scrolling. */
const COMPACTOR: Compactor = { ...noCompactor, preventCollision: true };

interface Props {
  dashboard: Dashboard;
  pageIndex: number;
  selectedId: string | undefined;
  keys: ReadonlyMap<string, CatalogKey>;
  onSelectPage: (index: number) => void;
  onSelect: (id: string | undefined) => void;
  onLayout: (layout: Layout) => void;
}

/**
 * The open page in a phone frame of the dashboard's orientation: the grid of the whole screen, the widgets as
 * simple tiles with live values. Drag a tile to move it, its corner to resize it. The real look is on the phone.
 */
export function PhonePreview({ dashboard, pageIndex, selectedId, keys, onSelectPage, onSelect, onLayout }: Props) {
  const grid = gridOf(dashboard);
  const screen = grid.landscape ? SCREEN.landscape : SCREEN.portrait;
  const gridWidth = screen.width - 2 * PADDING;
  const cellWidth = (gridWidth - (grid.columns - 1) * GAP) / grid.columns;
  const rowHeight = Math.round(cellWidth * screen.cellRatio);
  const gridHeight = grid.rows * rowHeight + (grid.rows - 1) * GAP;
  const page = dashboard.pages[pageIndex];

  const layout = useMemo<Layout>(
    () =>
      page.widgets.map(w => {
        const kind = findWidgetKind(w.kind);
        const p = w.position ?? { row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
        return {
          i: w.id,
          x: p.column,
          y: p.row,
          w: p.columnSpan,
          h: p.rowSpan,
          minW: Math.min(kind?.minSize.columns ?? 1, grid.columns),
          minH: Math.min(kind?.minSize.rows ?? 1, grid.rows),
          maxW: grid.columns,
          maxH: grid.rows,
        };
      }),
    [page.widgets, grid.columns, grid.rows],
  );

  return (
    <div className={`phone${grid.landscape ? ' landscape' : ''}`} style={{ width: screen.width + 24 }}>
      <div className="phone-screen" style={{ padding: PADDING }}>
        <div className="phone-head">
          {/* As on the phone: the gear to the settings and the connection dot, then the pages; no dashboard name. */}
          <span className="phone-gear" aria-hidden>
            ⚙
          </span>
          <span className="phone-dot" aria-hidden />
          <span className="phone-pages" role="tablist" aria-label="Pages">
            {dashboard.pages.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={i === pageIndex}
                className={i === pageIndex ? 'on' : undefined}
                onClick={() => onSelectPage(i)}>
                {p.name || '—'}
              </button>
            ))}
          </span>
        </div>
        <div
          className="phone-grid"
          style={{ width: gridWidth, height: gridHeight }}
          // A click on the empty grid clears the selection; clicks on tiles stop here.
          onClick={() => onSelect(undefined)}>
          <div className="phone-cells" aria-hidden>
            {Array.from({ length: grid.rows * grid.columns }, (_, n) => (
              <span
                key={n}
                style={{
                  left: (n % grid.columns) * (cellWidth + GAP),
                  top: Math.floor(n / grid.columns) * (rowHeight + GAP),
                  width: cellWidth,
                  height: rowHeight,
                }}
              />
            ))}
          </div>
          <ReactGridLayout
            key={page.id}
            layout={layout}
            width={gridWidth}
            autoSize={false}
            style={{ height: gridHeight }}
            gridConfig={{ cols: grid.columns, rowHeight, margin: [GAP, GAP], containerPadding: [0, 0], maxRows: grid.rows }}
            dragConfig={{ bounded: true, threshold: 4 }}
            resizeConfig={{ handles: ['se'] }}
            compactor={COMPACTOR}
            onLayoutChange={onLayout}>
            {page.widgets.map(w => (
              <div
                key={w.id}
                className={`tile-slot${w.id === selectedId ? ' selected' : ''}`}
                onClick={event => {
                  event.stopPropagation();
                  onSelect(w.id);
                }}>
                <Tile widget={w} info={keys.get(w.bind.value ?? '')} />
              </div>
            ))}
          </ReactGridLayout>
        </div>
      </div>
    </div>
  );
}

/** A widget as a simple card: title, live value, kind; the status color and blinking (critical only) as on the phone. */
const Tile = memo(function Tile({ widget, info }: { widget: DashboardWidget; info: CatalogKey | undefined }) {
  const value = useLiveValue(widget.bind.value);
  const kind = findWidgetKind(widget.kind);
  const status = statusOf(value, widget);
  const accent = accentOf(widget);
  const problems = widgetProblems(widget);
  const unit = optionString(widget, 'unit') ?? info?.unit ?? '';
  const title = widgetTitle(widget.title);

  const className = ['tile', status.level && !status.stale ? 'alert' : '', status.blink ? 'blink' : '', status.stale ? 'stale' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className} style={status.color ? { borderColor: status.color } : undefined}>
      <div className="tile-head">
        <span className="tile-dot" style={{ background: accent }} />
        <span className="tile-title">{title?.toUpperCase()}</span>
        {problems.length > 0 && (
          <span className="tile-problem" title={problems.join('\n')}>
            !
          </span>
        )}
      </div>
      <div className="tile-value" style={{ color: status.color }}>
        {show(widget, value, info, unit)}
      </div>
      <div className="tile-kind">{kind?.name ?? widget.kind}</div>
    </div>
  );
});

function show(widget: DashboardWidget, value: DataValue | undefined, info: CatalogKey | undefined, unit: string): string {
  const v = value?.v;
  if (v === undefined || v === null) return '—';
  if (typeof v === 'number') return `${formatNumber(v, info?.precision)}${unit ? ` ${unit}` : ''}`;
  if (typeof v === 'boolean') return v ? (optionString(widget, 'onLabel') ?? 'On') : (optionString(widget, 'offLabel') ?? 'Off');
  if (typeof v === 'string') return v;
  return toOption(v)?.label ?? '…';
}
