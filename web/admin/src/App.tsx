import { Component, useEffect, useRef, useState, type ReactNode } from 'react';

import { edition } from '@edition';

import type { AdminStatus } from './admin-types';
import { useMissingAdminKey } from './api';
import { Intro } from './intro';
import { useConnection } from './desk';
import { mayLeave } from './leave-guard';
import { DashboardsPage } from './pages/DashboardsPage';
import { DevicesPage } from './pages/DevicesPage';
import { EditorPage } from './pages/EditorPage';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatusPage } from './pages/StatusPage';
import { isSection } from './sections';
import { setThemePreference, useThemePreference, type ThemePreference } from './theme';
import { useAdmin } from './use-admin';

interface Section {
  id: string;
  label: string;
  page: () => ReactNode;
  /** The editor and the log need the room; other pages stay narrow, so the eyes don't travel across the screen. */
  wide?: boolean;
}

const SECTIONS: Section[] = [
  { id: 'status', label: 'Status', page: () => <StatusPage /> },
  { id: 'devices', label: 'Devices', page: () => <DevicesPage /> },
  { id: 'dashboards', label: 'Dashboards', page: () => <DashboardsPage /> },
  { id: 'editor', label: 'Editor', page: () => <EditorPage />, wide: true },
  { id: 'settings', label: 'Settings', page: () => <SettingsPage /> },
  { id: 'logs', label: 'Logs', page: () => <LogsPage />, wide: true },
];

/** The web simulation's parts (simulation/parts.tsx); undefined in the panel the server ships. */
const simulation = edition.simulation;
/** Pages that work with the PC itself: in the simulation, a note in their place. */
const NOT_SIMULATED = ['devices', 'settings', 'logs'];

/**
 * The section in the address (#/dashboards), so a reload stays on the same page. Every change of the address asks the
 * page with unsaved changes first (see leave-guard): a click in the menu, the browser's Back and Forward, a typed
 * address. When the user stays, the address goes back to the page shown.
 */
function useSection(): Section {
  // "#/settings/sources" is Settings too, opened on a part of it (sections.ts).
  const read = () => SECTIONS.find(s => isSection(window.location.hash, s.id)) ?? SECTIONS[0];
  const [section, setSection] = useState(read);
  const shown = useRef(section);
  useEffect(() => {
    const onChange = () => {
      const next = read();
      if (next === shown.current) return;
      if (!mayLeave()) {
        // Without a new hashchange; the history keeps an entry for the page left and returned to.
        window.history.replaceState(window.history.state, '', `#/${shown.current.id}`);
        return;
      }
      shown.current = next;
      setSection(next);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return section;
}

export function App() {
  const section = useSection();
  const page = simulation && NOT_SIMULATED.includes(section.id) ? <simulation.Note section={section.id} label={section.label} /> : section.page();
  const main = (
    <main className="content">
      <MissingKeyBanner />
      {!simulation && <DevHttpBanner />}
      {/* A new boundary for every page, so leaving a broken page clears its error. */}
      <PageBoundary key={section.id}>{page}</PageBoundary>
    </main>
  );

  return (
    <div className={section.wide ? 'shell wide' : 'shell'}>
      <Intro />
      {simulation && <simulation.Bar />}
      <header className="topbar">
        <div className="topbar-in">
          <a className="brand" href="#/status">
            <img className="brand-mark" src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" />
            DeskDash
          </a>
          <nav className="nav" aria-label="Sections">
            {SECTIONS.map(s => (
              <a key={s.id} href={`#/${s.id}`} className={s === section ? 'active' : undefined} aria-current={s === section ? 'page' : undefined}>
                {s.label}
              </a>
            ))}
          </nav>
          <div className="topbar-end">
            <ConnectionBadge />
            <ThemeSwitch />
          </div>
        </div>
      </header>
      {/* The simulation's phone beside the page (under it on a narrow window). */}
      {simulation ? (
        <div className="sim-body">
          {main}
          <simulation.Phone />
        </div>
      ) : (
        main
      )}
    </div>
  );
}

/** Shown while the server refuses this browser for want of the admin key (needed while phones on USB are set up). */
function MissingKeyBanner() {
  const missing = useMissingAdminKey();
  if (!missing) return null;
  return (
    <div className="key-banner" role="alert">
      <strong>This browser has no admin key</strong>, which the panel needs while phones on USB are set up. Open the
      panel once from the link the DeskDash server shows in its console when it starts (<span className="mono">{keyLink()}</span>), then reload this
      page; the tray's Open admin panel opens it with the key too. The key is also in <span className="mono">admin.key</span> in the server's data folder.
    </div>
  );
}

/** Shown while development lets devices in the network connect unencrypted (Server:DevHttp, Visual Studio only). */
function DevHttpBanner() {
  const status = useAdmin<AdminStatus>('/api/admin/status');
  if (!status.data?.encryption?.devHttp) return null;
  return (
    <div className="key-banner dev-banner" role="alert">
      <strong>Unencrypted connections allowed (development).</strong> Devices in the network may also connect over plain
      HTTP on port {window.location.port || '80'}, for the app in Expo Go. Set by <span className="mono">Server:DevHttp</span> in{' '}
      <span className="mono">appsettings.Development.json</span>; a release never does this.
    </div>
  );
}

/** The link with the key as the server shows it: localhost (the cookie's name) and the port this panel came from. */
function keyLink(): string {
  const port = window.location.port ? `:${window.location.port}` : '';
  return `http://localhost${port}/admin/?key=…`;
}

/**
 * Catches an error while a page is drawn (an unexpected answer, a dashboard file the editor did not foresee), so the
 * rest of the panel stays and the user can reload, instead of a blank window.
 */
class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-note" role="alert">
        <p className="strong">This page ran into an error and stopped.</p>
        <p className="mono">{this.state.error.message}</p>
        <p className="muted">Saved changes are safe on the server. Reload to try again; if it keeps happening, the Logs page may tell more.</p>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

function ConnectionBadge() {
  const state = useConnection();
  // Further attempts after a failure mean the server is gone: shown as such, like the phone's red dot.
  const shown = state.status === 'connecting' && state.retry ? 'waiting' : state.status;
  const text =
    state.status === 'connected'
      ? `Live · v${state.server}`
      : shown === 'waiting'
        ? 'No connection, retrying'
        : state.status === 'refused'
          ? 'Refused by the server'
          : 'Connecting…';
  const title = 'error' in state ? state.error : state.status === 'connected' ? `Connected to the DeskDash server ${state.server}` : undefined;
  return (
    <div className={`connection ${shown}`} title={title}>
      <span className="dot" aria-hidden />
      {text}
    </div>
  );
}

const THEMES: { value: ThemePreference; label: string; icon: ReactNode }[] = [
  {
    value: 'system',
    label: 'Like Windows',
    icon: (
      <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </>
    ),
  },
  {
    value: 'light',
    label: 'Light',
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
  },
  { value: 'dark', label: 'Dark', icon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /> },
];

function ThemeSwitch() {
  const preference = useThemePreference();
  return (
    <div className="segments icons" role="radiogroup" aria-label="Theme">
      {THEMES.map(t => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={preference === t.value}
          aria-label={t.label}
          title={t.label}
          className={preference === t.value ? 'on' : undefined}
          onClick={() => setThemePreference(t.value)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            {t.icon}
          </svg>
        </button>
      ))}
    </div>
  );
}
