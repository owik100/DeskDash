import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo } from 'react';

import { useDashboardId } from '@/lib/dashboard-context';
import { createLimitAlerts, tellingWidgets } from '@/lib/plan-limits/limit-alerts';
import { readPlanLimits } from '@/lib/plan-limits/limits';
import type { Dashboard, DashboardWidget } from '@/lib/protocol/types';
import { useData } from '@/lib/use-data';

/** The messages about the limits of AI plans, for the whole app (components/timer-alerts.tsx shows them). */
export const limitAlerts = createLimitAlerts(AsyncStorage);

/**
 * Watches the limits of the widgets that tell when a level is reached, on every page of the open dashboard. Only while
 * the app is on screen: in the background it is not connected to the PC.
 */
export function LimitWatch({ dashboard }: { dashboard: Dashboard }) {
  const widgets = useMemo(() => tellingWidgets(dashboard), [dashboard]);
  return widgets.map(widget => <Watch key={widget.id} widget={widget} />);
}

function Watch({ widget }: { widget: DashboardWidget }) {
  const dashboardId = useDashboardId() ?? '';
  const value = useData(widget.bind.value);
  useEffect(() => {
    const limits = value?.stale ? null : readPlanLimits(value?.v);
    if (limits) void limitAlerts.check(dashboardId, widget, limits, Date.now());
  }, [dashboardId, widget, value]);
  return null;
}
