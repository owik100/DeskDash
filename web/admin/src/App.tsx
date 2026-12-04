import { useEffect, useState, type ReactNode } from 'react';

import { useConnection } from './desk';
import { DashboardsPage } from './pages/DashboardsPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { StatusPage } from './pages/StatusPage';
import { setThemePreference, useThemePreference, type ThemePreference } from './theme';

interface Section {
  id: string;
  label: string;
  page: () => ReactNode;
}

const SECTIONS: Section[] = [
  { id: 'status', label: 'Status', page: () => <StatusPage /> },
  { id: 'dashboards', label: 'Dashboards', page: () => <DashboardsPage /> },
  {
    id: 'editor',
    label: 'Editor',
    page: () => <PlaceholderPage title="Editor" text="Build dashboards here: pages, widgets from the catalog, a live preview." />,
  },
  {
    id: 'settings',
    label: 'Settings',
    page: () => <PlaceholderPage title="Settings" text="Port, access from the network, thresholds and data sources." />,
  },
];

/** The section in the address (#/dashboards), so a reload stays on the same page. */
function useSection(): Section {
  const read = () => SECTIONS.find(s => `#/${s.id}` === window.location.hash) ?? SECTIONS[0];
  const [section, setSection] = useState(read);
  useEffect(() => {
    const onChange = () => setSection(read());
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
          <span className="brand-mark" aria-hidden />
          DeskDash
        </div>
        <ul className="nav">
          {SECTIONS.map(s => (
            <li key={s.id}>
              <a href={`#/${s.id}`} className={s === section ? 'active' : undefined} aria-current={s === section ? 'page' : undefined}>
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
      <main className="content">{section.page()}</main>
    </div>
  );
}

function ConnectionBadge() {
  const state = useConnection();
  const text =
    state.status === 'connected'
      ? `Live · server ${state.server}`
      : state.status === 'waiting'
        ? 'No connection, retrying'
        : state.status === 'refused'
          ? 'Refused by the server'
          : 'Connecting…';
  return (
    <div className={`connection ${state.status}`} title={'error' in state ? state.error : undefined}>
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
