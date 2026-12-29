import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { GAP, PageGrid } from '@/components/page-grid';
import { ThemePreferenceContext } from '@/hooks/theme-preference-context';
import { useTheme } from '@/hooks/use-theme-preference';
import { DashboardLook } from '@/hooks/use-widget-style';
import { DashboardIdContext, PreviewContext } from '@/lib/dashboard-context';
import type { CoveredPart } from '@/lib/covered-bottom';
import { dashboardGrid, pageCells } from '@/lib/grid-layout';
import { previewCovered } from '@/lib/preview-geometry';
import type { Dashboard } from '@/lib/protocol/types';

/** What the editor sends: the dashboard as it is being edited (not saved yet), the open page and the panel's scheme. */
interface PreviewMessage {
  type: 'deskdash.preview';
  dashboard: Dashboard;
  pageIndex: number;
  scheme: 'light' | 'dark';
}

type Shown = Pick<PreviewMessage, 'dashboard' | 'pageIndex' | 'scheme'>;

const noop = () => {};

/**
 * The editor's full preview, in the browser only (an iframe of /preview/embed in the panel's phone frame): one page
 * of the dashboard the editor sends, filling the frame, with live data as on the phone. Nothing here takes a click:
 * the editor lays its handles over it and lets no click through. No top bar, no page swipes, no sounds; the cells of
 * the grid are drawn under the widgets, as in the editor's simple view.
 * It says "deskdash.preview.ready" to the editor when it can take a dashboard.
 */
export default function EmbedScreen() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as Partial<PreviewMessage> | null;
      if (data?.type === 'deskdash.preview' && data.dashboard && typeof data.pageIndex === 'number') {
        setShown({ dashboard: data.dashboard, pageIndex: data.pageIndex, scheme: data.scheme === 'dark' ? 'dark' : 'light' });
      }
    };
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: 'deskdash.preview.ready' }, window.location.origin);
    return () => window.removeEventListener('message', receive);
  }, []);

  const measure = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setArea(old => (old && old.width === width && old.height === height ? old : { width, height }));
  }, []);

  // The panel's light or dark, not the app's own setting.
  const scheme = shown?.scheme ?? 'light';
  const preference = useMemo(() => ({ preference: scheme, setPreference: noop }), [scheme]);

  return (
    <ThemePreferenceContext.Provider value={preference}>
      {/* In the style of the dashboard as it is being edited. */}
      <DashboardLook styleId={shown?.dashboard.style}>
        <PreviewContext.Provider value>
          <Page shown={shown} area={area} onLayout={measure} />
        </PreviewContext.Provider>
      </DashboardLook>
    </ThemePreferenceContext.Provider>
  );
}

function Page({
  shown,
  area,
  onLayout,
}: {
  shown: Shown | null;
  area: { width: number; height: number } | null;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  const page = shown?.dashboard.pages[shown.pageIndex];
  const grid = shown ? dashboardGrid(shown.dashboard) : null;
  const covered = useMemo(
    () => (shown && area ? previewCovered(shown.dashboard, dashboardGrid(shown.dashboard), area.height) : undefined),
    [shown, area],
  );

  return (
    <View style={[styles.fill, { backgroundColor: theme.bg }]} onLayout={onLayout}>
      {shown && page && grid && area && (
        // Widgets find their status from the server under the dashboard's id (as saved: levels not saved yet show
        // after saving).
        <DashboardIdContext.Provider value={shown.dashboard.id}>
          <Cells columns={grid.columns} rows={grid.rows} width={area.width} height={area.height} covered={covered} color={theme.line} />
          <PageGrid page={page} columns={grid.columns} rows={grid.rows} width={area.width} height={area.height} covered={covered} />
        </DashboardIdContext.Provider>
      )}
    </View>
  );
}

/** The cells of the grid as dashed outlines, like the editor's (.phone-cells in web/admin/src/editor/editor.css). */
function Cells({
  columns,
  rows,
  width,
  height,
  covered,
  color,
}: {
  columns: number;
  rows: number;
  width: number;
  height: number;
  covered: CoveredPart | undefined;
  color: string;
}) {
  const cells = pageCells({ width, height, columns, rows, gap: GAP, covered });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: columns * rows }, (_, n) => {
        const box = cells.box(Math.floor(n / columns), n % columns, 1, 1);
        return (
          <View
            key={n}
            style={[
              styles.cell,
              {
                borderColor: color,
                left: Math.round(box.left),
                top: Math.round(box.top),
                width: Math.floor(box.width),
                // One row, also where a widget would reach the bottom: a wider one over it may end higher.
                height: Math.floor(cells.rowHeight),
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cell: { position: 'absolute', borderRadius: 10, borderWidth: 1, borderStyle: 'dashed' },
});
