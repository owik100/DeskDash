import { planServiceOf } from './plan-limits/services.ts';
import type { Dashboard } from './protocol/types';
import { isRateKey, isWeatherKey } from './protocol/widget-kinds.ts';

/**
 * How many of each the PC keeps at once: cities (DeskDash.Core WeatherProvider.MaxPlaces), pairs of currencies and
 * prices of coins (CurrencyProvider.MaxPairs, CoinProvider.MaxPairs).
 */
const KEPT: readonly { is: (key: string) => boolean; most: number }[] = [
  { is: isWeatherKey, most: 12 },
  { is: key => isRateKey(key) && key.startsWith('currency.'), most: 30 },
  { is: key => isRateKey(key) && key.startsWith('crypto.'), most: 30 },
];

/**
 * The data the PC gets from the internet (the weather, the rates, the limits of AI plans) on any page of the dashboard, each key
 * once: as main data, as a reading or as extra data. Not the ping, which goes every second.
 * With more cities (or pairs) than the PC keeps none of them: those of the other pages would take the place of the ones on screen.
 */
export function onlineKeysOf(dashboard: Pick<Dashboard, 'pages'>): string[] {
  const targets = dashboard.pages.flatMap(page => page.widgets.flatMap(widget => Object.values(widget.bind)));
  const keys = [...new Set(targets.filter(key => isWeatherKey(key) || isRateKey(key) || planServiceOf(key) !== undefined))];
  const tooMany = KEPT.filter(({ is, most }) => keys.filter(is).length > most);
  return keys.filter(key => !tooMany.some(({ is }) => is(key)));
}
