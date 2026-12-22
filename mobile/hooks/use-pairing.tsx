import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { BROWSER_CLIENT } from '@/constants/browser-client';
import { browserOrigin, readBrowserSession } from '@/lib/browser';
import { clearSavedDashboard } from '@/lib/saved-dashboard';
import { timers } from '@/lib/timers/use-timers';
import { tls } from '@/modules/deskdash-tls';

const STORAGE_KEY = 'deskdash.pairing';

/** What the phone got when it paired: its token opens the server's data and actions. */
export interface Pairing {
  token: string;
  deviceId: string;
  /** The name the server knows it by (the panel can rename it). */
  name: string;
  /** The address that answered when it paired. */
  server: string;
  /**
   * The SHA-256 of the computer's certificate, pinned: the app trusts no other there. Absent in a pairing from before
   * DeskDash encrypted the connection, and in a development pairing over plain HTTP.
   */
  fingerprint?: string;
  /** A browser session: the token is in the HttpOnly cookie, not in the app. */
  browser?: boolean;
}

interface PairingContextValue {
  /** Null while not paired, and always in the browser (the panel's preview uses the panel's viewer token). */
  pairing: Pairing | null;
  /** False until the saved pairing has been read. */
  loaded: boolean;
  savePairing: (pairing: Pairing) => Promise<void>;
  /** Forgets the token, the saved dashboard and the timers on this phone only; see unpair in app/settings.tsx for asking the server first. */
  forgetPairing: () => Promise<void>;
}

const PairingContext = createContext<PairingContextValue | null>(null);

/**
 * The pairing, kept in the phone's secure storage (Android Keystore, iOS Keychain), not in plain app storage. Its
 * fingerprint is pinned (modules/deskdash-tls) before anything connects: the pairing counts as read only after that.
 */
export function PairingProvider({ children }: { children: ReactNode }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [loaded, setLoaded] = useState(Platform.OS === 'web' && !BROWSER_CLIENT);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (!BROWSER_CLIENT) return;
      let live = true;
      readBrowserSession()
        .then(info => {
          if (!live) return;
          setPairing(
            info
              ? { token: '', deviceId: info.deviceId, name: info.name, server: browserOrigin(), browser: true }
              : null,
          );
        })
        .catch(err => console.warn('Could not read the browser session:', err))
        .finally(() => {
          if (live) setLoaded(true);
        });
      return () => {
        live = false;
      };
    }

    SecureStore.getItemAsync(STORAGE_KEY)
      .then(text => {
        const saved = parse(text);
        pin(saved);
        setPairing(saved);
      })
      .catch(err => console.warn('Could not read the pairing:', err))
      .finally(() => setLoaded(true));
  }, []);

  const savePairing = useCallback(async (next: Pairing) => {
    if (BROWSER_CLIENT) {
      setPairing(next);
      return;
    }

    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next));
    pin(next);
    setPairing(next);
  }, []);

  const forgetPairing = useCallback(async () => {
    void clearSavedDashboard(AsyncStorage);
    // Their widgets go with the dashboards.
    timers.clear();
    if (BROWSER_CLIENT) {
      setPairing(null);
      return;
    }

    await SecureStore.deleteItemAsync(STORAGE_KEY);
    pin(null);
    setPairing(null);
  }, []);

  const value = useMemo(() => ({ pairing, loaded, savePairing, forgetPairing }), [pairing, loaded, savePairing, forgetPairing]);
  return <PairingContext.Provider value={value}>{children}</PairingContext.Provider>;
}

export function usePairing(): PairingContextValue {
  const value = useContext(PairingContext);
  if (!value) throw new Error('usePairing needs a PairingProvider');
  return value;
}

/** The pinning's fingerprints: the pairing's, or none. */
export function pinnedFingerprints(pairing: Pairing | null): string[] {
  return pairing?.fingerprint ? [pairing.fingerprint] : [];
}

function pin(pairing: Pairing | null) {
  tls?.setPins(pinnedFingerprints(pairing));
}

function parse(text: string | null): Pairing | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<Pairing>;
    if (typeof value.token !== 'string' || typeof value.deviceId !== 'string') return null;
    const pairing: Pairing = { token: value.token, deviceId: value.deviceId, name: value.name ?? '', server: value.server ?? '' };
    if (typeof value.fingerprint === 'string') pairing.fingerprint = value.fingerprint;
    return pairing;
  } catch {
    return null;
  }
}
