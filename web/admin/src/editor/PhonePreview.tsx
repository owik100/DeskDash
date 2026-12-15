import { useEffect, useMemo, useRef, useState } from 'react';
import ReactGridLayout, { noCompactor, type Compactor, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';

import type { Dashboard, DashboardHead, DashboardWidget } from '@protocol/types';
import { findHeadKind } from '@protocol/head-kinds';
import { findWidgetKind, widgetProblems } from '@protocol/widget-kinds';

import { edition } from '@edition';

import { useScheme } from '../theme';
import { SAMPLE_BATTERY, batteryBadge } from '../../../../mobile/lib/battery-badge.ts';
import { HEAD_SLOT, gridOf } from './model';

/** Screen widths in the editor; cells keep about the proportions they have on a phone (85 × 68 px upright). */
const SCREEN = { portrait: { width: 380, cellRatio: 0.8 }, landscape: { width: 800, cellRatio: 0.72 } };
const PADDING = 12;
const GAP = 8;

/** Widgets stay where they are put; moving onto another one is refused (no pushing), as the phone has no scrolling. */
const COMPACTOR: Compactor = { ...noCompactor, preventCollision: true };

/** The phone app's page for the editor (mobile/app/embed.tsx). */
const EMBED_URL = edition.embedUrl;

interface Props {
  dashboard: Dashboard;
  pageIndex: number;
  selectedId: string | undefined;
  onSelectPage: (index: number) => void;
  onSelect: (id: string | undefined) => void;
  onLayout: (layout: Layout) => void;
}

/**
 * The open page in a phone frame of the dashboard's orientation: the grid of the whole screen, the widgets as the
 * phone app draws them (the app built for the browser, at /preview, in a frame under the grid, sent the dashboard as
 * it is being edited; it takes no clicks). Drag a widget to move it, its corner to resize it.
 */
export function PhonePreview({ dashboard, pageIndex, selectedId, onSelectPage, onSelect, onLayout }: Props) {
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
          <HeadSlot head={dashboard.head} selected={selectedId === HEAD_SLOT} onSelect={() => onSelect(HEAD_SLOT)} />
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
          <AppFrame dashboard={dashboard} pageIndex={pageIndex} width={gridWidth} height={gridHeight} />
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
                <TileFrame widget={w} />
              </div>
            ))}
          </ReactGridLayout>
        </div>
      </div>
    </div>
  );
}

/**
 * The head slot as the editor draws it: a dashed frame with "+" when empty, else the kind's widget with sample values
 * (the phone shows the device's own). A kind this version does not know shows its name, so it can still be cleared.
 */
function HeadSlot({ head, selected, onSelect }: { head: DashboardHead | undefined; selected: boolean; onSelect: () => void }) {
  const kind = findHeadKind(head?.kind);
  const badge = kind?.kind === 'battery' ? batteryBadge(SAMPLE_BATTERY.level, SAMPLE_BATTERY.charging) : null;
  const label = head ? `Head slot: ${kind?.name ?? head.kind}` : 'Head slot: empty, click to choose';
  return (
    <button
      type="button"
      className={`phone-head-slot${head ? '' : ' empty'}${selected ? ' selected' : ''}`}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}>
      {!head ? '+' : badge ? (
        <>
          <BatteryGlyph level={SAMPLE_BATTERY.level} />
          {badge.text}
        </>
      ) : (
        head.kind
      )}
    </button>
  );
}

/** A flat battery, 20 px wide: the outline with a nub, filled to the level. */
function BatteryGlyph({ level }: { level: number }) {
  return (
    <svg viewBox="0 0 20 12" width={20} height={12} fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <rect x={0.75} y={0.75} width={16} height={10.5} rx={2.5} />
      <path d="M19 4v4" strokeLinecap="round" />
      <rect x={2.5} y={2.5} width={12.5 * level} height={7} rx={1} fill="currentColor" stroke="none" />
    </svg>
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

/** The handle over a widget: only a frame, and a "!" when something is wrong. */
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
