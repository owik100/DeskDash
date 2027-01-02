import { planServiceOf } from './plan-limits/services.ts';
import type { Dashboard } from './protocol/types';
import { yearKeyOf } from './rates/span.ts';
import { isAirKey, isCalendarKey, isChannelKey, isFeedKey, isRateKey, isWeatherKey } from './protocol/widget-kinds.ts';

/**
 * How many of each the PC keeps at once: cities (DeskDash.Core WeatherProvider.MaxPlaces, AirProvider.MaxPlaces), pairs of currencies and
 * prices of coins (CurrencyProvider.MaxPairs, CoinProvider.MaxPairs), news feeds (FeedProvider.MaxFeeds), channels (ChannelProvider.MaxChannels),
 * calendars (CalendarProvider.MaxCalendars).
 */
const KEPT: readonly { is: (key: string) => boolean; most: number }[] = [
  { is: isWeatherKey, most: 12 },
  { is: isAirKey, most: 12 },
  { is: key => isRateKey(key) && key.startsWith('currency.'), most: 30 },
  { is: key => isRateKey(key) && key.startsWith('crypto.'), most: 30 },
  { is: isFeedKey, most: 20 },
  { is: isChannelKey, most: 20 },
  { is: isCalendarKey, most: 20 },
];

/**
 * The data the PC gets from the internet (the weather, the air, the rates, news, channels, calendars, the limits of AI plans) on any page of the dashboard, each key
 * once: as main data, as a reading or as extra data. Not the ping, which goes every second.
 * With more cities (or pairs) than the PC keeps none of them: those of the other pages would take the place of the ones on screen.
 */
export function onlineKeysOf(dashboard: Pick<Dashboard, 'pages'>): string[] {
  const targets = dashboard.pages.flatMap(page => page.widgets.flatMap(widget => Object.values(widget.bind)));
  const keys = [...new Set(targets.filter(key => isWeatherKey(key) || isAirKey(key) || isRateKey(key) || isFeedKey(key) || isChannelKey(key) || isCalendarKey(key) || planServiceOf(key) !== undefined))];
  const tooMany = KEPT.filter(({ is, most }) => keys.filter(is).length > most);
  const kept = keys.filter(key => !tooMany.some(({ is }) => is(key)));
  // The year of a coin whose chart shows more than comes with its price.
  const years = dashboard.pages.flatMap(page => page.widgets.filter(w => kept.includes(w.bind.value)).flatMap(w => yearKeyOf(w) ?? []));
  return [...kept, ...new Set(years)];
}
