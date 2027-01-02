/**
 * The dot at the right of the bar above the dashboard, as the tray's dot on the PC: green when connected, yellow while the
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

/** Whether the dot is drawn: a dashboard can leave out the green one, never the one that says the readings may be old. */
export function dotShown(light: ConnectionLight, whenConnected: boolean): boolean {
  return light !== 'connected' || whenConnected;
}

/** For screen readers, and the words the settings can show. */
export function connectionLightText(light: ConnectionLight): string {
  return light === 'connected' ? 'Connected' : light === 'connecting' ? 'Connecting' : 'Not connected';
}

/**
 * Whether the red frame of the "Connection alert" setting shows: the dot is red (the server is not reached) and the
 * option is on. Drawn in the app as a frame around the screen (app/index.tsx), where it is easier to see than the dot.
 */
export function alertFrameShown(connection: DeskConnection, show: boolean): boolean {
  return show && connectionLight(connection) === 'down';
}
