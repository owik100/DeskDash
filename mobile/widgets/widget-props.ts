import { AreaAccents, Palette, type ThemeTokens } from '@/constants/theme';
import type { DataValue, DashboardWidget } from '@/lib/protocol/types';
import { isPaletteName, isWidgetColor } from '@/lib/protocol/widget-kinds';

/** What every widget gets from the dashboard: its definition and the size of its cell in px. */
export interface WidgetProps {
  widget: DashboardWidget;
  width: number;
  height: number;
}

/**
 * The widget's accent: config.accent as a palette name ("jade", fits both themes) or a #hex color; otherwise the
 * color of the data's area (CPU, GPU...), or the brand accent.
 */
export function widgetAccent(widget: DashboardWidget, theme: ThemeTokens): string {
  // Read from config directly, not through the kind's options: a placeholder for an unknown kind has it too.
  const configured = widget.config?.accent;
  if (isWidgetColor(configured)) return isPaletteName(configured) ? Palette[configured][theme.scheme] : configured;
  const key = widget.bind.value ?? '';
  const area = AreaAccents.find(a => a.match(key));
  return area ? Palette[area.color][theme.scheme] : theme.accent;
}

/** The accent, unless the server marked the value as warning or critical. */
export function statusColor(value: DataValue | undefined, accent: string, theme: ThemeTokens): string {
  if (value?.s === 'critical') return theme.critical;
  if (value?.s === 'warning') return theme.warning;
  return accent;
}

/** Short text for the card's badge: a stale value first, then a status (never shown by color alone). */
export function valueBadge(value: DataValue | undefined): string | undefined {
  if (value?.stale) return 'stale';
  if (value?.s === 'critical') return 'critical';
  if (value?.s === 'warning') return 'warning';
  return undefined;
}
