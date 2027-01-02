import { createContext, useContext } from 'react';

/**
 * The id of the dashboard on screen. The server sends each widget's status under "dashboardId/widgetId" (a value's
 * "w"), so a widget needs it to find its own.
 */
export const DashboardIdContext = createContext<string | undefined>(undefined);

/** True in the editor's preview: a stopwatch, a timer or a pomodoro there only shows how it looks, and keeps nothing. */
export const PreviewContext = createContext(false);

/**
 * Whether the page a widget is on is at work: the open one, and the one a swipe brings in. The pages beside the open one are
 * made ready but wait (false): they ask the PC for nothing, show what they had last, and nothing moves or counts on them.
 * Undefined for what is on no page.
 */
export const PageLiveContext = createContext<boolean | undefined>(undefined);

/** True when what moves or counts should: also where there are no pages. */
export function usePageLive(): boolean {
  return useContext(PageLiveContext) !== false;
}

export function useDashboardId(): string | undefined {
  return useContext(DashboardIdContext);
}
