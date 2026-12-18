// The app's trust in the computer's certificate (android/: Kotlin). The server makes its own certificate, so no
// authority vouches for it: the app pins its SHA-256, from the pairing QR code or proved by the server for a code
// typed by hand (lib/protocol/pair.ts). Every connection of the app goes through it: the API, SignalR and the covers.
// Absent in Expo Go, on the web and on iOS: there the app reaches a server only over plain HTTP in development
// (a server started with Server:DevHttp).
import { requireOptionalNativeModule } from 'expo';

import type { PinningLike } from '@/lib/protocol/pair';

interface DeskdashTlsModule extends PinningLike {
  /** The fingerprint of a certificate refused at host:port since the pins were last set, or null. */
  rejectedFingerprint(host: string, port: number): string | null;
}

/** The pinning, or null where the app has none (Expo Go, the web, iOS). */
export const tls = requireOptionalNativeModule<DeskdashTlsModule>('DeskdashTls');
