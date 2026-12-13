import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_WIDGET_STYLE, WidgetStyles, widgetStyle, type WidgetShape, type WidgetStyle } from '@/constants/widget-styles';

interface DashboardLookValue {
  style: WidgetStyle;
  /** Lets the screen under it name the style once its dashboard has come (useDashboardStyle). */
  setShown: (id: string | undefined) => void;
}

const DashboardLookContext = createContext<DashboardLookValue | null>(null);

/**
 * A dashboard screen in its widget style (constants/widget-styles.ts): inside it useTheme() gives the style's colors
 * (background, cards, text, data colors) instead of the app's, so the screen and its widgets match. The style is the
 * dashboard's own (Dashboard.style): given here when it is known, or named from below with useDashboardStyle.
 * The settings and the other screens keep the app's colors.
 */
export function DashboardLook({ styleId, children }: { styleId?: string; children: ReactNode }) {
  const [shown, setShown] = useState<string>();
  const style = widgetStyle(styleId ?? shown);
  return <DashboardLookContext.Provider value={{ style, setShown }}>{children}</DashboardLookContext.Provider>;
}

/** Names the style of the dashboard on screen for the DashboardLook above; undefined (loading, an error) is Basic. */
export function useDashboardStyle(id: string | undefined): void {
  const setShown = useContext(DashboardLookContext)?.setShown;
  useEffect(() => {
    setShown?.(id);
  }, [id, setShown]);
}

/** The widget style in force here: the dashboard's inside DashboardLook, else null (the app's own colors). */
export function useDashboardLook(): WidgetStyle | null {
  return useContext(DashboardLookContext)?.style ?? null;
}

/** The shapes of widget parts (card corners, rings, charts) in the style in force. */
export function useWidgetShape(): WidgetShape {
  return (useDashboardLook() ?? WidgetStyles[DEFAULT_WIDGET_STYLE]).shape;
}
