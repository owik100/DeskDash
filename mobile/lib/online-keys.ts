import { planServiceOf } from './plan-limits/services.ts';
import type { Dashboard } from './protocol/types';
import { isWeatherKey } from './protocol/widget-kinds.ts';

/** How many cities the PC keeps at once (DeskDash.Core WeatherProvider.MaxPlaces). */
const MAX_PLACES = 12;

/**
 * The data the PC gets from the internet (the weather, the limits of AI plans) on any page of the dashboard, each key
 * once: as main data, as a reading or as extra data. Not the ping, which goes every second.
 * With more cities than the PC keeps none of them: those of the other pages would take the place of the ones on screen.
 */
export function onlineKeysOf(dashboard: Pick<Dashboard, 'pages'>): string[] {
  const targets = dashboard.pages.flatMap(page => page.widgets.flatMap(widget => Object.values(widget.bind)));
  const keys = [...new Set(targets.filter(key => isWeatherKey(key) || planServiceOf(key) !== undefined))];
  return keys.filter(isWeatherKey).length > MAX_PLACES ? keys.filter(key => !isWeatherKey(key)) : keys;
}
