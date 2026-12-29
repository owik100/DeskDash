import { useEffect, useMemo } from 'react';

import { askLook, askLookOf, shownAsks } from '@/lib/ai-sessions/asks';
import { createSessionAlerts, tellingWidget } from '@/lib/ai-sessions/session-alerts';
import { readSessions } from '@/lib/ai-sessions/sessions';
import { useDashboardId } from '@/lib/dashboard-context';
import type { Dashboard, DashboardWidget } from '@/lib/protocol/types';
import { useDeskClient } from '@/lib/desk-provider';
import { useData } from '@/lib/use-data';

/** The messages about AI sessions, for the whole app (components/timer-alerts.tsx shows them). */
export const sessionAlerts = createSessionAlerts();

/** A session is between two states for a moment, when it is allowed something at once or asked the next thing: not said. */
const SETTLE_MS = 2000;

/**
 * Watches the sessions for the widget that tells when one waits or is done, on every page of the open dashboard. Only
 * while the app is on screen: in the background it is not connected to the PC.
 */
export function SessionWatch({ dashboard }: { dashboard: Dashboard }) {
  const widget = useMemo(() => tellingWidget(dashboard), [dashboard]);
  // How the questions come up over every screen (components/agent-asks.tsx).
  useEffect(() => askLook.set(askLookOf(dashboard)), [dashboard]);
  return widget ? <Watch widget={widget} /> : null;
}

function Watch({ widget }: { widget: DashboardWidget }) {
  const dashboardId = useDashboardId() ?? '';
  const client = useDeskClient();
  const value = useData(widget.bind.value);
  useEffect(() => {
    const read = value?.stale ? null : readSessions(value?.v, client?.clockShift());
    if (!read || read.problem) return;
    const timer = setTimeout(() => sessionAlerts.check(dashboardId, widget, read.sessions, Date.now()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [dashboardId, client, widget, value]);
  useEffect(() => {
    const asked = () => sessionAlerts.asked(shownAsks.sessions());
    asked();
    const stop = shownAsks.subscribe(asked);
    return () => {
      stop();
      sessionAlerts.clear();
    };
  }, []);
  return null;
}
