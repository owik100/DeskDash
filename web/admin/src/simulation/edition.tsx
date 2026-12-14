import { browserServer } from '../../../../mobile/lib/demo/browser-server.ts';
import { DemoHub } from '../../../../mobile/lib/demo/demo-hub.ts';
import type { Edition } from '../edition-types';
import { showNotice } from './notice';
import { EditorCallout, PhoneFrame, SimulationBar, SimulationNote } from './parts';
import { ensureStorage } from './storage-fallback';
import { simulatedSend } from './transport';
import './simulation.css';

/**
 * The web simulation's panel (npm run build:simulation): the admin API and the hub are answered by a simulated server
 * in this browser (mobile/lib/demo/simulation.ts), shared with the phone frame beside the page.
 */
// Before anything reads storage: this module is evaluated before the theme and the pages (App.tsx imports it first).
ensureStorage(window);
const server = browserServer();
const version: string = import.meta.env.VITE_DESKDASH_VERSION;

export const edition: Edition = {
  send: simulatedSend(server, version, showNotice),
  createHub: () => new DemoHub({ server, version, phoneEvents: false }),
  embedUrl: `${import.meta.env.BASE_URL}phone/embed`,
  // A visitor lands in the editor with a ready dashboard; nothing here reads their own PC.
  startSection: 'editor',
  liveHeading: 'The simulated PC now',
  simulation: { Bar: SimulationBar, Note: SimulationNote, Phone: PhoneFrame, EditorCallout },
};
