import { useCallback } from 'react';

import { useDeskClient } from '@/lib/desk-provider';
import type { ActionResult, JsonValue } from '@/lib/protocol/types';

/**
 * A function that runs an action on the server: useAction('audio.setVolume') → (value) => Promise<result>.
 * Never throws; a problem comes back as { ok: false, error, code }.
 */
export function useAction(id: string): (value?: JsonValue) => Promise<ActionResult> {
  const client = useDeskClient();
  return useCallback(
    (value?: JsonValue) =>
      client
        ? client.action(id, value)
        : Promise.resolve<ActionResult>({ ok: false, error: 'No server address', code: 'notConnected' }),
    [client, id],
  );
}
