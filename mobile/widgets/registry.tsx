import type { ComponentType } from 'react';

import { GaugeWidget } from '@/widgets/gauge-widget';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import type { WidgetProps } from '@/widgets/widget-props';

/** Widget kind → component. A kind missing here (newer server, typo) shows as a placeholder, never a crash. */
const widgets: Record<string, ComponentType<WidgetProps>> = {
  gauge: GaugeWidget,
};

export function widgetComponent(kind: string): ComponentType<WidgetProps> {
  return widgets[kind] ?? PlaceholderWidget;
}
