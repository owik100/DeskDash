import { useSyncExternalStore } from 'react';

import { browserServer } from '../../../../mobile/lib/demo/browser-server.ts';
import { leaveNow } from '../leave-guard';
import { hideNotice, useNotice } from './notice';

/** Where a visitor gets the real thing. */
const INSTALL_URL = 'https://github.com/owik100/DeskDash#install';

const NOTES: Record<string, string> = {
  devices: 'In DeskDash on your PC, this is where you pair your devices.',
  settings: "In DeskDash on your PC, this is where you change the server's settings.",
  logs: "In DeskDash on your PC, this is where you see the server's log.",
};

/** Above the top bar on every page: what this is, the way to the real thing, and a way back to the start. */
export function SimulationBar() {
  return (
    <div className="sim-bar" role="note">
      <div className="sim-bar-in">
        <span>This is a simulation in your browser. Nothing is installed.</span>
        <a href={INSTALL_URL} target="_blank" rel="noopener noreferrer">
          Get DeskDash →
        </a>
        <button type="button" className="ghost quiet" onClick={resetDemo}>
          Reset demo
        </button>
      </div>
      <Notice />
    </div>
  );
}

/** What a button would have done in DeskDash on the PC (Open folder), at the bottom of the page for a few seconds. */
function Notice() {
  const notice = useNotice();
  if (!notice) return null;
  return (
    <div className="sim-notice" role="status">
      <span>{notice}</span>
      <button type="button" className="link" onClick={hideNotice} aria-label="Close">
        ✕
      </button>
    </div>
  );
}

/** At the top of Status: the editor is where the simulation shows the most. */
export function EditorCallout() {
  return (
    <section className="card sim-callout">
      <div className="grow">
        <p className="strong">Make the dashboard your own</p>
        <p className="muted">Add, move and resize widgets in the editor; the phone shows them as soon as you save.</p>
      </div>
      <a className="primary" href="#/editor">
        Open the editor →
      </a>
    </section>
  );
}

/**
 * Back to the demo dashboard and the first audio, in this tab and in the phone beside it. The editor with unsaved
 * changes asks first; staying there changes nothing.
 */
function resetDemo() {
  if (!window.confirm('Reset the demo? Your dashboards in this simulation go back to the start.')) return;
  if (!leaveNow()) return;
  browserServer().reset();
  for (const key of Object.keys(sessionStorage)) if (key.startsWith('deskdash.')) sessionStorage.removeItem(key);
  window.location.reload();
}

/** A page the simulation has no part of: what it is for, and where to get it. */
export function SimulationNote({ section, label }: { section: string; label: string }) {
  return (
    <>
      <header className="page-head">
        <h1>{label}</h1>
      </header>
      <section className="card sim-note">
        <p>{NOTES[section] ?? 'In DeskDash on your PC, this page works with your computer.'}</p>
        <p className="muted">This simulation shows the dashboards, the editor and the status.</p>
        <a href={INSTALL_URL} target="_blank" rel="noopener noreferrer">
          Get DeskDash →
        </a>
      </section>
    </>
  );
}

/** The phone's screen in CSS px, upright (a common phone); a sideways dashboard turns it. */
const SCREEN = { width: 360, height: 760 };
/** How wide the screen is drawn beside the page, upright and sideways. */
const SHOWN_WIDTH = { portrait: 300, landscape: 460 };

const subscribe = (onChange: () => void) => {
  const stop = browserServer().onChange(onChange);
  return () => void stop();
};
const sideways = () => browserServer().phoneDashboard()?.profile === 'phone-landscape';

/**
 * The phone app beside the page, as a phone shows the dashboard: live, and its sliders and buttons work. The app is
 * laid out at a phone's size and drawn smaller, turned for a sideways dashboard (the app can't turn a browser).
 */
export function PhoneFrame() {
  const landscape = useSyncExternalStore(subscribe, sideways);
  const screen = landscape ? { width: SCREEN.height, height: SCREEN.width } : SCREEN;
  const scale = (landscape ? SHOWN_WIDTH.landscape : SHOWN_WIDTH.portrait) / screen.width;
  return (
    <aside className="sim-phone" aria-label="Demo phone">
      <div className="sim-phone-body" style={{ width: screen.width * scale, height: screen.height * scale }}>
        <iframe
          className="sim-phone-screen"
          src={`${import.meta.env.BASE_URL}phone/`}
          title="DeskDash on a demo phone"
          style={{ width: screen.width, height: screen.height, transform: `scale(${scale})` }}
        />
      </div>
      <p className="muted small-text">The phone shows the dashboard you open or save in the editor.</p>
    </aside>
  );
}
