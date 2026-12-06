import { useCallback, useSyncExternalStore } from 'react';

import { useDeskClient } from '@/lib/desk-provider';
import type { HistoryPoint } from '@/lib/protocol/client';
import type { DataValue } from '@/lib/protocol/types';

const NO_HISTORY: readonly HistoryPoint[] = Object.freeze([]);
const noop = () => {};

/**
 * The current value of a data key, e.g. useData('cpu.usage') → { v: 34.2 }; undefined until the
 * first value arrives. Subscribes the key on the server while the component is mounted, and re-renders the
 * component only when this key changes. Without a key: undefined, nothing subscribed.
 */
export function useData(key: string | undefined): DataValue | undefined {
  const client = useDeskClient();
  const subscribe = useCallback(
    (onChange: () => void) => (key ? client?.watch(key, onChange) : undefined) ?? noop,
    [client, key],
  );
  const get = useCallback(() => (key ? client?.get(key) : undefined), [client, key]);
  return useSyncExternalStore(subscribe, get);
}

/** The last readings of a number key (about a minute), oldest first, for charts. Subscribes like {@link useData}. */
export function useHistory(key: string): readonly HistoryPoint[] {
  const client = useDeskClient();
  const subscribe = useCallback((onChange: () => void) => client?.watch(key, onChange) ?? noop, [client, key]);
  const get = useCallback(() => client?.history(key) ?? NO_HISTORY, [client, key]);
  return useSyncExternalStore(subscribe, get);
}
