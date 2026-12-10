/**
 * The dot next to the gear on the dashboard, as the tray's dot on the PC: green when connected, yellow while the
 * first attempt runs (the app just opened or came back), red when the server can't be reached, also while the app
 * keeps trying in the background, and when there is no server or no pairing.
 */
import type { DeskConnection } from '@/lib/desk-provider';

export type ConnectionLight = 'connected' | 'connecting' | 'down';

export function connectionLight(connection: DeskConnection): ConnectionLight {
  switch (connection.status) {
    case 'connected':
      return 'connected';
    case 'connecting':
      return connection.retry ? 'down' : 'connecting';
    case 'paused':
      return 'connecting';
    default:
      return 'down';
  }
}

/** For screen readers, and the words the settings can show. */
export function connectionLightText(light: ConnectionLight): string {
  return light === 'connected' ? 'Connected' : light === 'connecting' ? 'Connecting' : 'Not connected';
}
