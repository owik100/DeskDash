import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

const STORAGE_KEY = 'deskdash.pairing';

/** What the phone got when it paired: its token opens the server's data and actions. */
export interface Pairing {
  token: string;
  deviceId: string;
  /** The name the server knows it by (the panel can rename it). */
  name: string;
  /** The address that answered when it paired. */
  server: string;
}

interface PairingContextValue {
  /** Null while not paired, and always in the browser (the panel's preview uses the panel's viewer token). */
  pairing: Pairing | null;
  /** False until the saved pairing has been read. */
  loaded: boolean;
  savePairing: (pairing: Pairing) => Promise<void>;
  /** Forgets the token on this phone only; see unpair in app/settings.tsx for asking the server first. */
  forgetPairing: () => Promise<void>;
}

const PairingContext = createContext<PairingContextValue | null>(null);

/** The pairing, kept in the phone's secure storage (Android Keystore, iOS Keychain), not in plain app storage. */
export function PairingProvider({ children }: { children: ReactNode }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [loaded, setLoaded] = useState(Platform.OS === 'web');

  useEffect(() => {
    if (Platform.OS === 'web') return;
    SecureStore.getItemAsync(STORAGE_KEY)
      .then(text => setPairing(parse(text)))
      .catch(err => console.warn('Could not read the pairing:', err))
      .finally(() => setLoaded(true));
  }, []);

  const savePairing = useCallback(async (next: Pairing) => {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next));
    setPairing(next);
  }, []);

  const forgetPairing = useCallback(async () => {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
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

function parse(text: string | null): Pairing | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<Pairing>;
    return typeof value.token === 'string' && typeof value.deviceId === 'string'
      ? { token: value.token, deviceId: value.deviceId, name: value.name ?? '', server: value.server ?? '' }
      : null;
  } catch {
    return null;
  }
}
