import { useEffect, useState } from 'react';

import { usePairing } from '@/hooks/use-pairing';
import { useServerUrl } from '@/hooks/use-server-url';
import { useAuthHeaders, useConnection, useDeskClient } from '@/lib/desk-provider';
import type { DeviceInfo } from '@/lib/protocol/types';
import { ownDevice } from '@/lib/use-dashboard';

/**
 * This device as the PC knows it, for what the panel lets it do: asked again when it connects and when the panel changes
 * something. Undefined when not known and in the demo.
 */
export function useOwnDevice(): DeviceInfo | undefined {
  const { serverUrl } = useServerUrl();
  const paired = usePairing().pairing !== null;
  const authHeaders = useAuthHeaders();
  const client = useDeskClient();
  const connected = useConnection().status === 'connected';
  const [device, setDevice] = useState<DeviceInfo>();
  useEffect(() => {
    if (!serverUrl || !paired || !connected) return;
    const controller = new AbortController();
    const ask = async () => {
      const me = await ownDevice(serverUrl, authHeaders(), controller.signal);
      if (!controller.signal.aborted) setDevice(before => (JSON.stringify(before) === JSON.stringify(me) ? before : me));
    };
    void ask();
    const stop = client?.onDashboardsChanged(() => void ask());
    return () => {
      controller.abort();
      stop?.();
    };
  }, [serverUrl, paired, connected, authHeaders, client]);
  return paired ? device : undefined;
}
