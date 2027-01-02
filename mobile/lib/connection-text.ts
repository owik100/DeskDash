import { isNotPaired } from './protocol/pair.ts';
import type { DeskConnection } from './desk-provider';

export interface ConnectionText {
  text: string;
  /** What the dot beside it says: it works, it does not, or neither (yet). */
  tone: 'ok' | 'bad' | 'none';
  /** What happens next, when that is not clear. */
  note?: string;
}

/** The connection to the PC in a few words, for the settings. */
export function connectionText(connection: DeskConnection): ConnectionText {
  switch (connection.status) {
    case 'connected':
      return { text: 'Connected', tone: 'ok' };
    case 'waiting':
      return { text: 'PC not reached', tone: 'bad', note: 'The app keeps trying by itself.' };
    case 'connecting':
      return connection.retry
        ? { text: 'PC not reached', tone: 'bad', note: 'The app keeps trying by itself.' }
        : { text: 'Connecting…', tone: 'none' };
    case 'paused':
      return { text: 'Connecting…', tone: 'none' };
    case 'refused':
      return isNotPaired(connection.error)
        ? { text: 'Pair again', tone: 'bad', note: 'The PC does not know this device any more.' }
        : { text: 'The PC refused the connection', tone: 'bad', note: connection.error };
    case 'pairAgain':
      return { text: 'Pair again', tone: 'bad', note: 'This pairing no longer works.' };
    case 'notPaired':
      return { text: 'Not paired', tone: 'none', note: 'Go back to the start screen to pair with your PC.' };
    case 'noServer':
      return { text: 'No address yet', tone: 'none' };
  }
}
