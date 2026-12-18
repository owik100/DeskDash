import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

const STORAGE_KEY = 'deskdash.serverUrl';

interface ServerUrlContextValue {
  /** Saved server address, e.g. https://192.168.0.102:5268, or '' when not set yet. */
  serverUrl: string;
  /** False until the saved value has been read from storage. */
  loaded: boolean;
  setServerUrl: (url: string) => Promise<void>;
}

const ServerUrlContext = createContext<ServerUrlContextValue | null>(null);

/**
 * Normalizes user input: trims, adds the scheme when none is given (http, or https for pairing), drops trailing
 * slashes. Returns null when the result is not a valid http(s) address.
 */
export function normalizeServerUrl(input: string, scheme: 'http' | 'https' = 'http'): string | null {
  let url = input.trim();
  if (url === '') return null;
  if (!/^https?:\/\//i.test(url)) url = `${scheme}://${url}`;
  url = url.replace(/\/+$/, '');
  return /^https?:\/\/[^\s/:]+(:\d{1,5})?$/i.test(url) ? url : null;
}

export function ServerUrlProvider({ children }: { children: ReactNode }) {
  const [serverUrl, setServerUrlState] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      // In the browser the app comes from the server itself (/preview), so that is its server unless another is set.
      .then(value => setServerUrlState(value ?? (Platform.OS === 'web' ? window.location.origin : '')))
      .catch(err => console.warn('Could not read server URL:', err))
      .finally(() => setLoaded(true));
  }, []);

  const setServerUrl = useCallback(async (url: string) => {
    await AsyncStorage.setItem(STORAGE_KEY, url);
    setServerUrlState(url);
  }, []);

  const value = useMemo(() => ({ serverUrl, loaded, setServerUrl }), [serverUrl, loaded, setServerUrl]);

  return <ServerUrlContext.Provider value={value}>{children}</ServerUrlContext.Provider>;
}

export function useServerUrl(): ServerUrlContextValue {
  const ctx = useContext(ServerUrlContext);
  if (!ctx) throw new Error('useServerUrl must be used inside ServerUrlProvider');
  return ctx;
}
