import { createContext, useContext } from 'react';

/**
 * The id of the dashboard on screen. The server sends each widget's status under "dashboardId/widgetId" (a value's
 * "w"), so a widget needs it to find its own.
 */
export const DashboardIdContext = createContext<string | undefined>(undefined);

/** True in the editor's preview: a stopwatch, a timer or a pomodoro there only shows how it looks, and keeps nothing. */
export const PreviewContext = createContext(false);

export function useDashboardId(): string | undefined {
  return useContext(DashboardIdContext);
}
