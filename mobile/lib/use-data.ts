import { useCallback, useContext, useSyncExternalStore } from 'react';

import { PageLiveContext } from '@/lib/dashboard-context';
import { useDeskClient } from '@/lib/desk-provider';
import type { HistoryPoint } from '@/lib/protocol/client';
import type { DataValue } from '@/lib/protocol/types';

const NO_HISTORY: readonly HistoryPoint[] = Object.freeze([]);
const noop = () => {};

/**
 * The current value of a data key, e.g. useData('cpu.usage') → { v: 34.2 }; undefined until the
 * first value arrives. Subscribes the key on the server while the component is mounted, and re-renders the
 * component only when this key changes. Without a key: undefined, nothing subscribed.
 * On a page that waits beside the open one nothing is subscribed: it shows the last value of a moment ago, as an opened
 * page does until the new one is there (PageLiveContext).
 */
export function useData(key: string | undefined): DataValue | undefined {
  const client = useDeskClient();
  const live = useContext(PageLiveContext);
  const subscribe = useCallback(
    (onChange: () => void) => (key ? (live === false ? client?.onForget(onChange) : client?.watch(key, onChange)) : undefined) ?? noop,
    [client, key, live],
  );
  const get = useCallback(
    () => (key ? (client?.get(key) ?? (live === undefined ? undefined : client?.last(key))) : undefined),
    [client, key, live],
  );
  return useSyncExternalStore(subscribe, get);
}

/** The last readings of a number key (about a minute), oldest first, for charts. Subscribes like {@link useData}. */
export function useHistory(key: string): readonly HistoryPoint[] {
  const client = useDeskClient();
  const live = useContext(PageLiveContext);
  const subscribe = useCallback(
    (onChange: () => void) => (live === false ? client?.onForget(onChange) : client?.watch(key, onChange)) ?? noop,
    [client, key, live],
  );
  const get = useCallback(() => {
    if (!client) return NO_HISTORY;
    const own = client.history(key);
    return own.length > 0 || live === undefined ? own : client.lastHistory(key);
  }, [client, key, live]);
  return useSyncExternalStore(subscribe, get);
}
