import { useCallback, useEffect, useState } from 'react';

import { AdminError, adminFetch } from './api';

export interface AdminData<T> {
  /** The last good answer; kept while a refresh fails, so the page doesn't go blank. */
  data: T | undefined;
  error: AdminError | undefined;
  loading: boolean;
  reload: () => void;
}

/** GET an admin API path, again every <paramref name="refreshMs"/> when given and on reload(). */
export function useAdmin<T>(path: string, refreshMs?: number): AdminData<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<AdminError>();
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {
    let current = true;
    adminFetch<T>(path)
      .then(answer => {
        if (!current) return;
        setData(answer);
        setError(undefined);
      })
      .catch((failure: unknown) => {
        if (!current) return;
        setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, version]);

  useEffect(() => {
    if (!refreshMs) return;
    const timer = setInterval(reload, refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs, reload]);

  return { data, error, loading, reload };
}
