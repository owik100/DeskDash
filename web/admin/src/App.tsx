import { Component, useEffect, useRef, useState, type ReactNode } from 'react';

import { useMissingAdminKey } from './api';
import { useConnection } from './desk';
import { mayLeave } from './leave-guard';
import { DashboardsPage } from './pages/DashboardsPage';
import { DevicesPage } from './pages/DevicesPage';
import { EditorPage } from './pages/EditorPage';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatusPage } from './pages/StatusPage';
import { setThemePreference, useThemePreference, type ThemePreference } from './theme';

interface Section {
  id: string;
  label: string;
  page: () => ReactNode;
}

const SECTIONS: Section[] = [
  { id: 'status', label: 'Status', page: () => <StatusPage /> },
  { id: 'devices', label: 'Devices', page: () => <DevicesPage /> },
  { id: 'dashboards', label: 'Dashboards', page: () => <DashboardsPage /> },
  { id: 'editor', label: 'Editor', page: () => <EditorPage /> },
  { id: 'settings', label: 'Settings', page: () => <SettingsPage /> },
  { id: 'logs', label: 'Logs', page: () => <LogsPage /> },
];

/**
 * The section in the address (#/dashboards), so a reload stays on the same page. Every change of the address asks the
 * page with unsaved changes first (see leave-guard): a click in the menu, the browser's Back and Forward, a typed
 * address. When the user stays, the address goes back to the page shown.
 */
function useSection(): Section {
  const read = () => SECTIONS.find(s => `#/${s.id}` === window.location.hash) ?? SECTIONS[0];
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

  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">
          <img className="brand-mark" src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" />
          DeskDash
        </div>
        <ul className="nav">
          {SECTIONS.map(s => (
            <li key={s.id}>
              <a
                href={`#/${s.id}`}
                className={s === section ? 'active' : undefined} aria-current={s === section ? 'page' : undefined}>
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="sidebar-foot">
          <ConnectionBadge />
          <ThemeSwitch />
        </div>
      </nav>
      <main className="content">
        <MissingKeyBanner />
        {/* A new boundary for every page, so leaving a broken page clears its error. */}
        <PageBoundary key={section.id}>{section.page()}</PageBoundary>
      </main>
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
      ? `Live · server ${state.server}`
      : shown === 'waiting'
        ? 'No connection, retrying'
        : state.status === 'refused'
          ? 'Refused by the server'
          : 'Connecting…';
  return (
    <div className={`connection ${shown}`} title={'error' in state ? state.error : undefined}>
      <span className="dot" aria-hidden />
      {text}
    </div>
  );
}

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function ThemeSwitch() {
  const preference = useThemePreference();
  return (
    <div className="segments" role="radiogroup" aria-label="Theme">
      {THEMES.map(t => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={preference === t.value}
          className={preference === t.value ? 'on' : undefined}
          onClick={() => setThemePreference(t.value)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
