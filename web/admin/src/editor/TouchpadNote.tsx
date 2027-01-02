import { useEffect, useState } from 'react';

import type { AdminDevices } from '../admin-types';
import { adminFetch } from '../api';

/** The touchpad has nothing to choose, but a device has to be allowed the mouse first: says when none is. */
export function TouchpadNote() {
  const [noneAllowed, setNoneAllowed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    // Only for the note: without the answer there is none.
    adminFetch<AdminDevices>('/api/admin/devices', { signal: abort.signal }).then(
      ({ devices }) => !abort.signal.aborted && setNoneAllowed(devices.length > 0 && !devices.some(d => d.controlsMouse)),
      () => {},
    );
    return () => abort.abort();
  }, []);
  return noneAllowed ? (
    <p className="option-note warning-text">
      None of your devices may use the mouse: turn on Mouse in <a href="#/devices">Devices</a> → Permissions.
    </p>
  ) : (
    <p className="option-note">Nothing to choose. Only devices with Mouse turned on in Devices → Permissions can use it.</p>
  );
}
