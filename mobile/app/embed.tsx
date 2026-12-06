import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { PageGrid } from '@/components/page-grid';
import { ThemePreferenceContext } from '@/hooks/theme-preference-context';
import { useTheme } from '@/hooks/use-theme-preference';
import { DashboardIdContext } from '@/lib/dashboard-context';
import { dashboardGrid } from '@/lib/grid-layout';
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
 * the editor lays its handles over it and lets no click through. No top bar, no page swipes, no sounds.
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
      <Page shown={shown} area={area} onLayout={measure} />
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

  return (
    <View style={[styles.fill, { backgroundColor: theme.bg }]} onLayout={onLayout}>
      {shown && page && grid && area && (
        // Widgets find their status from the server under the dashboard's id (as saved: levels not saved yet show
        // after saving).
        <DashboardIdContext.Provider value={shown.dashboard.id}>
          <PageGrid page={page} columns={grid.columns} rows={grid.rows} width={area.width} height={area.height} />
        </DashboardIdContext.Provider>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
