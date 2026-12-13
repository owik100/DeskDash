import { AreaAccents, type ThemeTokens } from '@/constants/theme';
import type { DashboardWidget } from '@/lib/protocol/types';
import { themeColor } from '@/lib/widget-logic';

/** What every widget gets from the dashboard: its definition and the size of its cell in px. */
export interface WidgetProps {
  widget: DashboardWidget;
  width: number;
  height: number;
}

/**
 * The widget's accent: config.accent as a palette name ("jade", fits both schemes and the widget style) or a #hex color;
 * otherwise the color of the data's area (CPU, GPU...), or the brand accent (the text ink).
 */
export function widgetAccent(widget: DashboardWidget, theme: ThemeTokens): string {
  const key = widget.bind.value ?? '';
  const area = AreaAccents.find(a => a.match(key));
  const fallback = area ? theme.palette[area.color] : theme.accent;
  // Read from config directly, not through the kind's options: a placeholder for an unknown kind has it too.
  const configured = widget.config?.accent;
  return themeColor(typeof configured === 'string' ? configured : undefined, theme, fallback);
}
