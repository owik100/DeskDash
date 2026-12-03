import { AreaAccents, Palette, type PaletteName, type ThemeTokens } from '@/constants/theme';
import type { DataValue, DashboardWidget } from '@/lib/protocol/types';

/** What every widget gets from the dashboard: its definition and the size of its cell in px. */
export interface WidgetProps {
  widget: DashboardWidget;
  width: number;
  height: number;
}

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function isPaletteName(value: string): value is PaletteName {
  return Object.prototype.hasOwnProperty.call(Palette, value);
}

/**
 * The widget's accent: config.accent as a palette name ("jade", fits both themes) or a #hex color; otherwise the
 * color of the data's area (CPU, GPU...), or the brand accent.
 */
export function widgetAccent(widget: DashboardWidget, theme: ThemeTokens): string {
  const configured = widget.config?.accent;
  if (typeof configured === 'string') {
    if (isPaletteName(configured)) return Palette[configured][theme.scheme];
    if (HEX_COLOR.test(configured)) return configured;
  }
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

export function configNumber(widget: DashboardWidget, name: string, fallback: number): number {
  const value = widget.config?.[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function configString(widget: DashboardWidget, name: string, fallback: string): string {
  const value = widget.config?.[name];
  return typeof value === 'string' ? value : fallback;
}
