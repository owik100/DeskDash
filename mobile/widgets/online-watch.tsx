import { useEffect, useMemo } from 'react';

import { useDeskClient } from '@/lib/desk-provider';
import { onlineKeysOf } from '@/lib/online-keys';
import type { Dashboard } from '@/lib/protocol/types';

const noop = () => {};

/**
 * Watches the data from the internet on every page of the open dashboard, not only the one on screen: the PC then keeps
 * it up to date (the weather every 15 minutes, the air every 30, news and calendars every 15, the limits of AI plans every five), and turning to its page shows it at
 * once. Without this the page would open with nothing yet while the PC asks.
 */
export function OnlineWatch({ dashboard }: { dashboard: Dashboard }) {
  const client = useDeskClient();
  const keys = useMemo(() => onlineKeysOf(dashboard), [dashboard]);
  useEffect(() => {
    if (!client) return;
    const stops = keys.map(key => client.watch(key, noop));
    return () => stops.forEach(stop => stop());
  }, [client, keys]);
  return null;
}
