import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import ReactGridLayout, { noCompactor, type Compactor, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';

import type { Dashboard, DashboardWidget, HeadWidget } from '@protocol/types';
import { DOT_KIND, dotWhenConnected, findHeadKind } from '@protocol/head-kinds';
import { findWidgetKind, widgetProblems } from '@protocol/widget-kinds';

import { edition } from '@edition';

import { useScheme } from '../theme';
import { SAMPLE_BATTERY, batteryBadge } from '../../../../mobile/lib/battery-badge.ts';
import { clockFormatOf, clockText, msToNextMinute } from '../../../../mobile/lib/clock-text.ts';
import { coveredHeight, coveredPlaces } from '../../../../mobile/lib/covered-bottom.ts';
import { pageCells } from '../../../../mobile/lib/grid-layout.ts';
import { pageBarMode, pageIndicator } from '../../../../mobile/lib/page-indicator.ts';
import { BarIcon } from './bar-icons';
import {
  PREVIEW_GAP as GAP,
  PREVIEW_PADDING as PADDING,
  previewGrid,
  previewHead,
} from '../../../../mobile/lib/preview-geometry.ts';
import { AreaIcon } from './icons';
import { MAX_WIDGETS_PER_PAGE, dropPlace, gridOf, headOf, headSelection, nextHeadKind, previewMode, type GridPoint, type NewWidget } from './model';
import { widgetGroup } from './presets';
import { swapFor, type Place } from './swap';

/**
 * Widgets stay where they are put; one moved onto another pushes nothing away, as the phone has no scrolling: they change
 * places when they fit (swap.ts), else it is refused.
 */
const COMPACTOR: Compactor = { ...noCompactor, preventCollision: true };

/** The phone app's page for the editor (mobile/app/embed.tsx). */
const EMBED_URL = edition.embedUrl;

interface Props {
  dashboard: Dashboard;
  pageIndex: number;
  selectedId: string | undefined;
  /** Whether the phone app answers the embed's address; undefined while it is being asked (see EditorPage). */
  previewBuilt: boolean | undefined;
  /** The simple preview: only when the app is not built; the widgets show as just their names, for editing to work. */
  simple: boolean;
  onSelectPage: (index: number) => void;
  onSelect: (id: string | undefined) => void;
  onAddHead: () => void;
  onLayout: (layout: Layout) => void;
  /** The new widget being dragged from the list, and where it was let go. */
  adding: NewWidget | undefined;
  onDropNew: (widget: NewWidget, at: GridPoint) => void;
  /** There are more dashboards: the phone then has the button that changes them. */
  several: boolean;
}

/**
 * The open page in a phone frame of the dashboard's orientation: the grid of the whole screen, the widgets as the
 * phone app draws them (the app built for the browser, at /preview, in a frame under the grid, sent the dashboard as
 * it is being edited; it takes no clicks). Drag a widget to move it, onto another one to change places with it, its corner
 * to resize it. A new one is dropped on it from the list (AddWidgetPanel).
 */
export function PhonePreview({ dashboard, pageIndex, selectedId, previewBuilt, simple, onSelectPage, onSelect, onAddHead, onLayout, adding, onDropNew, several }: Props) {
  const grid = gridOf(dashboard);
  const metrics = previewGrid(grid.landscape, grid.columns, grid.rows, dashboard);
  const screen = { width: metrics.screenWidth };
  const gridWidth = metrics.width;
  const rowHeight = metrics.rowHeight;
  const gridHeight = metrics.height;
  const covered = metrics.covered;
  // Drawn as it is, also where it takes nothing of the grid (a narrow foot at the edge).
  const screenHeight = previewHead(dashboard) + gridHeight + 2 * PADDING;
  const hidden = coveredHeight(dashboard.coveredBottom, screenHeight);
  const cells = pageCells({ width: gridWidth, height: gridHeight, columns: grid.columns, rows: grid.rows, gap: GAP, covered });
  /** How far the widget goes under the last row, beside the covered part, where the grid library knows no row. */
  const reachOf = ({ position: p }: DashboardWidget) =>
    p ? cells.box(p.row, p.column, p.rowSpan, p.columnSpan).height - (p.rowSpan * (rowHeight + GAP) - GAP) : 0;
  const page = dashboard.pages[pageIndex];
  const head = headOf(dashboard);
  const mode = previewMode(previewBuilt, simple);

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

  /** Where the widgets go when the dragged one is dropped now, as it changes places with others; undefined: it does not. */
  const [swap, setSwap] = useState<readonly Place[]>();
  const gridBox = useRef<HTMLDivElement>(null);
  /** The layout the grid made of a drop that changed places: not the one to keep. */
  const refused = useRef<Layout>(undefined);

  /** Where a new widget from the list is held over the page. */
  const [over, setOver] = useState<GridPoint>();
  const newPlace = adding && over && page.widgets.length < MAX_WIDGETS_PER_PAGE ? dropPlace(page, grid, adding.kind, over) : undefined;
  const pointOf = (event: DragEvent<HTMLDivElement>): GridPoint => {
    const from = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - from.left) / (cells.cellWidth + GAP), y: (event.clientY - from.top) / (rowHeight + GAP) };
  };

  /** The places when the widget is dropped where it is held now. */
  function swapAt(id: string | undefined, tile: HTMLElement | null | undefined): readonly Place[] | undefined {
    if (id === undefined || !tile || !gridBox.current) return undefined;
    const from = gridBox.current.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    const at = { x: (box.left - from.left) / (cells.cellWidth + GAP), y: (box.top - from.top) / (rowHeight + GAP) };
    return swapFor(layout, id, at, grid);
  }

  // The phone app is not built and the simple preview is not on: the server answers the embed with its "build the
  // preview" page, and the grid and pages of the editor would be drawn over nothing of the app, so the phone shows
  // only that page.
  if (mode === 'build') {
    return (
      <div className={`phone${grid.landscape ? ' landscape' : ''}`} style={{ width: screen.width + 24 }}>
        <div className="phone-screen phone-screen-bare" style={{ height: screenHeight }}>
          <iframe
            className="phone-screen-fill"
            src={EMBED_URL}
            title="The phone preview is not built yet"
            tabIndex={-1}
            aria-hidden
          />
        </div>
      </div>
    );
  }

  const bar = (
    <div className="phone-head">
      {/* As on the phone: the pages at the left (their names, or the open one's name with dots when they don't fit), then the mini widgets with the connection dot, the list of dashboards when there are several and the gear to the settings; no dashboard name. */}
      <PageTitle dashboard={dashboard} pageIndex={pageIndex} onSelectPage={onSelectPage} />
      <div className="phone-head-widgets">
        {head.map((w, i) => (
          <HeadWidgetButton
            key={i}
            widget={w}
            selected={selectedId === headSelection(i)}
            onSelect={() => onSelect(headSelection(i))}
          />
        ))}
        {nextHeadKind(dashboard) !== undefined && (
          <button type="button" className="phone-head-slot empty" aria-label="Add a mini widget" onClick={onAddHead}>
            +
          </button>
        )}
      </div>
      {several && <BarIcon name="dashboard" size={22} />}
      <BarIcon name="settings" size={22} />
    </div>
  );

  return (
    <div className="phone-place">
      {/* Hidden on the phone: above it, still to be set up and to change the page with. */}
      {dashboard.hideTopBar && (
        <div className="phone-bar-away" style={{ width: gridWidth }}>
          {bar}
          <p className="muted small">On the device this bar comes with a tap on the line at the top of the screen.</p>
        </div>
      )}
      <div className={`phone${grid.landscape ? ' landscape' : ''}`} style={{ width: screen.width + 24 }}>
        <div className="phone-screen" style={{ padding: PADDING }}>
          {hidden > 0 && (
            <div className="phone-covered" aria-hidden>
              {coveredPlaces(dashboard).map(({ from, to }, i) => (
                <span key={i} style={{ height: hidden, left: `${from}%`, width: `${to - from}%` }} />
              ))}
            </div>
          )}
          {!dashboard.hideTopBar && bar}
          {dashboard.hideTopBar && <span className="phone-handle" aria-hidden />}
          <div
            ref={gridBox}
            className={`phone-grid${swap ? ' swapping' : ''}`}
            style={{ width: gridWidth, height: gridHeight }}
            // A click on the empty grid clears the selection; clicks on tiles stop here.
            onClick={() => onSelect(undefined)}
            onDragOver={event => {
              if (!adding) return;
              // Taken anywhere: where there is no room the list says so.
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
              setOver(pointOf(event));
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setOver(undefined);
            }}
            onDrop={event => {
              if (!adding) return;
              event.preventDefault();
              setOver(undefined);
              onDropNew(adding, pointOf(event));
            }}>
            {/* One row each, also where a widget would reach the bottom: a wider one over them may end higher. */}
            <div className="phone-cells" aria-hidden>
              {Array.from({ length: grid.rows * grid.columns }, (_, n) => (
                <span key={n} style={{ ...cells.box(Math.floor(n / grid.columns), n % grid.columns, 1, 1), height: rowHeight }} />
              ))}
            </div>
            {/* Over the cells: the app draws its own (app/embed.tsx); the simple preview has no app, only the names. */}
            {mode === 'app' && <AppFrame dashboard={dashboard} pageIndex={pageIndex} width={gridWidth} height={gridHeight} />}
            {newPlace && <div className="swap-place" style={cells.box(newPlace.row, newPlace.column, newPlace.rowSpan, newPlace.columnSpan)} aria-hidden />}
            {swap?.map(p => (
              <div key={p.i} className="swap-place" style={cells.box(p.y, p.x, p.h, p.w)} aria-hidden />
            ))}
            <ReactGridLayout
              key={page.id}
              layout={layout}
              width={gridWidth}
              autoSize={false}
              style={{ height: gridHeight - (covered?.height ?? 0) }}
              gridConfig={{ cols: grid.columns, rowHeight, margin: [GAP, GAP], containerPadding: [0, 0], maxRows: grid.rows }}
              dragConfig={{ bounded: true, threshold: 4 }}
              resizeConfig={{ handles: ['se'] }}
              compactor={COMPACTOR}
              onDrag={(_layout, old, _new, _place, _event, tile) => {
                const next = swapAt(old?.i, tile);
                // Most moves of the mouse change nothing.
                setSwap(shown => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
              }}
              onDragStop={(dropped, old, _new, _place, _event, tile) => {
                const places = swapAt(old?.i, tile);
                setSwap(undefined);
                if (!places) return;
                refused.current = dropped;
                onLayout(layout.map(l => ({ ...l, ...places.find(p => p.i === l.i) })));
              }}
              onLayoutChange={next => {
                if (next !== refused.current) onLayout(next);
              }}>
              {page.widgets.map(w => (
                <div
                  key={w.id}
                  className={`tile-slot${w.id === selectedId ? ' selected' : ''}`}
                  style={{ '--reach': `${reachOf(w)}px` } as CSSProperties}
                  onClick={event => {
                    event.stopPropagation();
                    onSelect(w.id);
                  }}>
                  {mode === 'simple' ? <SimpleTile widget={w} /> : <TileFrame widget={w} />}
                </div>
              ))}
            </ReactGridLayout>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The pages in the bar, as the phone shows them (mobile/app/index.tsx PageTitle): the names of all of them while they
 * fit, the open one standing out; else the open page's name with a dot per page, or above MAX_PAGE_DOTS a counter between
 * two arrows (pageBarMode, pageIndicator); one page: its name only. A click opens a page. The names stay laid out, hidden, while
 * they don't fit, so they are measured again after a rename or a change of the frame.
 */
function PageTitle({
  dashboard,
  pageIndex,
  onSelectPage,
}: {
  dashboard: Dashboard;
  pageIndex: number;
  onSelectPage: (index: number) => void;
}) {
  const title = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<{ names: number; available: number }>();
  const pages = dashboard.pages;
  const mode = pageBarMode(pages.length, widths?.names, widths?.available);
  const indicator = pageIndicator(pages.length, pageIndex);
  const shown = mode === 'names';

  // After every render (names, frame width): cheap, and only a changed measure renders again.
  useLayoutEffect(() => {
    if (!title.current || !names.current) return;
    const next = { names: names.current.scrollWidth, available: title.current.clientWidth };
    setWidths(old => (old && old.names === next.names && old.available === next.available ? old : next));
  });

  const name = <span className="phone-page-name">{pages[pageIndex]?.name || '—'}</span>;

  return (
    <div className="phone-title" ref={title}>
      {mode !== 'single' && (
        <span ref={names} className={`phone-pages${shown ? '' : ' measure'}`} role="tablist" aria-label="Pages" aria-hidden={!shown || undefined}>
          {pages.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={i === pageIndex}
              tabIndex={shown ? undefined : -1}
              className={i === pageIndex ? 'on' : undefined}
              onClick={() => onSelectPage(i)}>
              {p.name || '—'}
            </button>
          ))}
        </span>
      )}
      {!shown && name}
      {!shown && indicator.kind === 'dots' && (
        <span className="phone-page-dots">
          {pages.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className={i === pageIndex ? 'on' : undefined}
              title={p.name}
              aria-current={i === pageIndex ? 'page' : undefined}
              aria-label={`Open page ${p.name}`}
              onClick={() => onSelectPage(i)}
            />
          ))}
        </span>
      )}
      {!shown && indicator.kind === 'counter' && (
        <span className="phone-page-count">
          <PageArrow by={-1} page={pages[pageIndex - 1]?.name} onClick={() => onSelectPage(pageIndex - 1)} />
          {indicator.text}
          <PageArrow by={1} page={pages[pageIndex + 1]?.name} onClick={() => onSelectPage(pageIndex + 1)} />
        </span>
      )}
    </div>
  );
}

/** To the page before or after the open one, beside the counter, as on the phone. */
function PageArrow({ by, page, onClick }: { by: 1 | -1; page: string | undefined; onClick: () => void }) {
  return (
    <button type="button" disabled={page === undefined} title={page} aria-label={page === undefined ? (by === 1 ? 'Next page' : 'Previous page') : `Open page ${page}`} onClick={onClick}>
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={by === 1 ? 'M10 7l5 5l-5 5' : 'M14 7l-5 5l5 5'} />
      </svg>
    </button>
  );
}

/**
 * A mini widget of the top bar as the editor draws it: the clock with the browser's time, the battery with sample
 * values (the phone shows the device's own). A kind this version does not know shows its name, so it can be removed.
 */
function HeadWidgetButton({ widget, selected, onSelect }: { widget: HeadWidget; selected: boolean; onSelect: () => void }) {
  if (widget.kind === DOT_KIND) {
    // Here also when the phone leaves it out (an empty ring), to be turned on again.
    const always = dotWhenConnected(widget);
    return (
      <button
        type="button"
        className={`phone-head-slot dot${selected ? ' selected' : ''}`}
        aria-label={always ? 'Connection dot' : 'Connection dot, hidden while connected'}
        title="Connection dot"
        aria-pressed={selected}
        onClick={onSelect}>
        <span className={`phone-dot${always ? '' : ' off'}`} aria-hidden />
      </button>
    );
  }
  const kind = findHeadKind(widget.kind);
  const badge = kind?.kind === 'battery' ? batteryBadge(SAMPLE_BATTERY.level, SAMPLE_BATTERY.charging) : null;
  return (
    <button
      type="button"
      className={`phone-head-slot${selected ? ' selected' : ''}`}
      aria-label={`Mini widget: ${kind?.name ?? widget.kind}`}
      aria-pressed={selected}
      onClick={onSelect}>
      {kind?.kind === 'clock' ? (
        <ClockText config={widget.config} />
      ) : badge ? (
        <>
          <BarIcon name="battery" size={22} />
          {badge.text}
        </>
      ) : kind?.kind === 'timer' ? (
        <>
          <BarIcon name="hourglass" size={16} />
          4:32
        </>
      ) : (
        widget.kind
      )}
    </button>
  );
}

/** The browser's time, drawn again on each full minute. */
function ClockText({ config }: { config: HeadWidget['config'] }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), msToNextMinute(now));
    return () => clearTimeout(timer);
  }, [now]);
  const { time, suffix } = clockText(now, clockFormatOf(config));
  return (
    <>
      {time}
      {suffix && <span className="phone-clock-suffix">{suffix}</span>}
    </>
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
    <>
      <iframe
        ref={frame}
        className="app-frame"
        src={EMBED_URL}
        title="The page as the phone shows it"
        tabIndex={-1}
        aria-hidden
        style={{ width, height }}
      />
      {/* Until the app says it is ready the frame is blank, so a quiet loading mark over it; it takes no clicks. */}
      {!ready && (
        <div className="preview-loading" role="status">
          <span className="preview-loading-spinner" aria-hidden />
          <span className="muted small">Loading…</span>
        </div>
      )}
    </>
  );
}

/**
 * The tile in the simple preview (the phone app not built, see EditorPage): the area's icon and the name the app
 * would show on the card (the widget's title, or the kind's name), so widgets are still told apart and edited.
 */
function SimpleTile({ widget }: { widget: DashboardWidget }) {
  const kind = findWidgetKind(widget.kind);
  const problems = widgetProblems(widget);
  return (
    <div className="tile-simple">
      <AreaIcon group={widgetGroup(widget)} />
      <span className="tile-simple-name">{widget.title?.trim() || kind?.name || widget.kind}</span>
      {problems.length > 0 && <ProblemMark problems={problems} />}
    </div>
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
