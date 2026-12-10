import { memo, useEffect, useMemo, useRef, useState } from 'react';
import ReactGridLayout, { noCompactor, type Compactor, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';

import type { CatalogKey, Dashboard, DashboardWidget, DataValue } from '@protocol/types';
import { findWidgetKind, optionString, widgetProblems } from '@protocol/widget-kinds';

import { numberText, toOption, widgetTitle } from '../../../../mobile/lib/widget-logic.ts';
import { useScheme } from '../theme';
import { gridOf } from './model';
import { accentOf, statusOf, useLiveValue } from './live';

/** Screen widths in the editor; cells keep about the proportions they have on a phone (85 × 68 px upright). */
const SCREEN = { portrait: { width: 380, cellRatio: 0.8 }, landscape: { width: 800, cellRatio: 0.72 } };
const PADDING = 12;
const GAP = 8;

/** Widgets stay where they are put; moving onto another one is refused (no pushing), as the phone has no scrolling. */
const COMPACTOR: Compactor = { ...noCompactor, preventCollision: true };

/** How the editor shows the widgets: simple tiles, or the phone app itself (built for the browser, at /preview). */
export type PreviewLook = 'simple' | 'full';

/** The phone app's page for the editor (mobile/app/embed.tsx). */
const EMBED_URL = '/preview/embed';

interface Props {
  look: PreviewLook;
  dashboard: Dashboard;
  pageIndex: number;
  selectedId: string | undefined;
  keys: ReadonlyMap<string, CatalogKey>;
  onSelectPage: (index: number) => void;
  onSelect: (id: string | undefined) => void;
  onLayout: (layout: Layout) => void;
}

/**
 * The open page in a phone frame of the dashboard's orientation: the grid of the whole screen, the widgets as simple
 * tiles with live values ("simple"), or as the phone app draws them ("full": the app in a frame under the grid, sent
 * the dashboard as it is being edited; it takes no clicks). Drag a widget to move it, its corner to resize it.
 */
export function PhonePreview({ look, dashboard, pageIndex, selectedId, keys, onSelectPage, onSelect, onLayout }: Props) {
  const full = look === 'full';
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
    <div className={`phone${grid.landscape ? ' landscape' : ''}${full ? ' full' : ''}`} style={{ width: screen.width + 24 }}>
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
          {/* Over the cells: the app draws its own (app/embed.tsx). */}
          {full && <AppFrame dashboard={dashboard} pageIndex={pageIndex} width={gridWidth} height={gridHeight} />}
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
                {full ? <TileFrame widget={w} /> : <Tile widget={w} info={keys.get(w.bind.value ?? '')} />}
              </div>
            ))}
          </ReactGridLayout>
        </div>
      </div>
    </div>
  );
}

/**
 * The phone app's page in a frame the size of the grid, sent the dashboard, the open page and the panel's light or
 * dark whenever they change (and when the page says it is ready). Read only: no clicks or keys reach it.
 */
function AppFrame({ dashboard, pageIndex, width, height }: { dashboard: Dashboard; pageIndex: number; width: number; height: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const scheme = useScheme();

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (event.source === frame.current?.contentWindow && data?.type === 'deskdash.preview.ready') setReady(true);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  useEffect(() => {
    if (!ready) return;
    frame.current?.contentWindow?.postMessage({ type: 'deskdash.preview', dashboard, pageIndex, scheme }, window.location.origin);
  }, [ready, dashboard, pageIndex, scheme]);

  return (
    <iframe
      ref={frame}
      className="app-frame"
      src={EMBED_URL}
      title="The page as the phone shows it"
      tabIndex={-1}
      aria-hidden
      style={{ width, height }}
    />
  );
}

/** The handle over a widget of the real preview: only a frame, and the same "!" as a simple tile when something is wrong. */
function TileFrame({ widget }: { widget: DashboardWidget }) {
  const problems = widgetProblems(widget);
  return <div className="tile-frame">{problems.length > 0 && <ProblemMark problems={problems} />}</div>;
}

/** A yellow "!" with what is wrong in its tooltip. */
function ProblemMark({ problems }: { problems: readonly string[] }) {
  return (
    <span className="tile-problem" title={problems.join('\n')}>
      !
    </span>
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
        {problems.length > 0 && <ProblemMark problems={problems} />}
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
  if (typeof v === 'number') return numberText(v, unit, info?.precision);
  if (typeof v === 'boolean') return v ? (optionString(widget, 'onLabel') ?? 'On') : (optionString(widget, 'offLabel') ?? 'Off');
  if (typeof v === 'string') return v;
  return toOption(v)?.label ?? '…';
}
