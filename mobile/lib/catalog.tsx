import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuthHeaders, useConnection, useDeskClient } from '@/lib/desk-provider';
import { DEMO_CATALOG, DEMO_URL } from '@/lib/demo/demo-data';
import type { Catalog, CatalogAction, CatalogKey } from '@/lib/protocol/types';

interface CatalogIndex {
  /** Server the catalog came from; an index of another server is ignored. */
  url: string;
  keys: Map<string, CatalogKey>;
  actions: Map<string, CatalogAction>;
}

const CatalogContext = createContext<CatalogIndex | null>(null);

/**
 * The server's catalog (GET /api/catalog): units and precision of keys, ranges of actions, and what needs setup.
 * Loaded at every connection, so a key that became available (e.g. LibreHardwareMonitor started) shows up, and
 * again when the server says CatalogChanged.
 */
export function CatalogProvider({ children }: { children: ReactNode }) {
  const client = useDeskClient();
  const authHeaders = useAuthHeaders();
  const connected = useConnection().status === 'connected';
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => client?.onCatalogChanged(() => setVersion(v => v + 1)), [client]);

  useEffect(() => {
    if (client?.url === DEMO_URL) {
      setIndex(indexOf(DEMO_URL, DEMO_CATALOG));
      return;
    }
    if (!client || !connected) return;
    const controller = new AbortController();
    fetch(`${client.url}/api/catalog`, { signal: controller.signal, headers: authHeaders() })
      .then(response => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((catalog: Catalog) => setIndex(indexOf(client.url, catalog)))
      .catch(error => {
        if (!controller.signal.aborted) console.log(`DeskDash: catalog not loaded: ${error.message}`);
      });
    return () => controller.abort();
  }, [client, connected, version, authHeaders]);

  const current = index && client && index.url === client.url ? index : null;
  return <CatalogContext.Provider value={current}>{children}</CatalogContext.Provider>;
}

function indexOf(url: string, catalog: Catalog): CatalogIndex {
  return {
    url,
    keys: new Map(catalog.keys.map(key => [key.key, key])),
    actions: new Map(catalog.actions.map(action => [action.id, action])),
  };
}

/** What the catalog says about a data key; undefined until the catalog is loaded or when it does not know the key. */
export function useCatalogKey(key: string | undefined): CatalogKey | undefined {
  const index = useContext(CatalogContext);
  return key ? index?.keys.get(key) : undefined;
}

/** What the catalog says about an action (e.g. its value range). */
export function useCatalogAction(id: string | undefined): CatalogAction | undefined {
  const index = useContext(CatalogContext);
  return id ? index?.actions.get(id) : undefined;
}
