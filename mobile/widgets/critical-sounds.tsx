import { useEffect } from 'react';

import { useDashboardId } from '@/lib/dashboard-context';
import type { Dashboard, DashboardWidget } from '@/lib/protocol/types';
import { useData } from '@/lib/use-data';
import { serverStatus, widgetRef, widgetSoundDelay } from '@/lib/widget-logic';
import { startRinging, stopRinging } from '@/widgets/ringer';

/**
 * Watches every widget of the dashboard with a sound, on every page (not only the one on screen). When one stays
 * critical for its time, the alert starts and repeats until no such widget is critical any more. The status is the
 * server's; the phone only measures how long it lasts, from when the app saw it. Stale values do not count.
 */
export function CriticalSounds({ dashboard }: { dashboard: Dashboard }) {
  const widgets = dashboard.pages.flatMap(page => page.widgets).filter(w => widgetSoundDelay(w) !== undefined);
  return widgets.map(widget => <SoundWatch key={widget.id} widget={widget} />);
}

function SoundWatch({ widget }: { widget: DashboardWidget }) {
  const dashboardId = useDashboardId();
  const value = useData(widget.bind.value ?? '');
  const critical = value?.stale !== true && serverStatus(value, dashboardId, widget.id) === 'critical';
  const delay = widgetSoundDelay(widget);
  const ref = widgetRef(dashboardId ?? '', widget.id);

  // Starts the wait when the widget turns critical; leaving critical (or the widget going away) stops its sound.
  useEffect(() => {
    if (!critical || delay === undefined) return;
    const timer = setTimeout(() => startRinging(ref, 'critical'), delay * 1000);
    return () => {
      clearTimeout(timer);
      stopRinging(ref);
    };
  }, [critical, delay, ref]);

  return null;
}
