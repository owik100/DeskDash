import { useState } from 'react';

import type { AdminDashboard, AdminDashboards } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading } from '../components';
import { useDashboardsChanged } from '../desk';
import { CREATE_IN_EDITOR, OPEN_IN_EDITOR } from './EditorPage';
import { NewDashboardDialog } from '../editor/NewDashboardDialog';
import { useAdmin } from '../use-admin';

export function DashboardsPage() {
  const { data, error, loading, reload } = useAdmin<AdminDashboards>('/api/admin/dashboards');
  const [actionError, setActionError] = useState<AdminError>();
  const [busy, setBusy] = useState<string>();
  const [creating, setCreating] = useState(false);

  // Saved in another tab, edited by hand in the folder, or deleted here: the server says so and the list follows.
  useDashboardsChanged(reload);

  /** The server opens it in Explorer: a page in the browser can't open folders of the computer. */
  async function openFolder() {
    setActionError(undefined);
    try {
      await adminFetch('/api/admin/dashboards/folder/open', { method: 'POST' });
    } catch (failure) {
      setActionError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    }
  }

  async function remove(dashboard: AdminDashboard) {
    if (!window.confirm(`Delete "${dashboard.name}" (${dashboard.file})? Phones showing it switch to another dashboard.`)) return;
    setBusy(dashboard.id);
    setActionError(undefined);
    try {
      await adminFetch(`/api/admin/dashboards/${encodeURIComponent(dashboard.id)}`, { method: 'DELETE' });
      reload();
    } catch (failure) {
      setActionError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <>
      <header className="page-head">
        <h1>Dashboards</h1>
        <p className="muted">Your dashboards: the screens your devices show. Saved changes appear on the devices at once.</p>
      </header>
      {error && <ErrorNote error={error} />}
      {actionError && <ErrorNote error={actionError} />}
      {loading && !data && !error && <Loading />}
      {data && (
        <>
          <section className="card">
            <div className="list-actions">
              {data.dashboards.length === 0 && <p className="muted">No dashboards yet.</p>}
              <button type="button" className="ghost" title={data.folder} onClick={() => void openFolder()}>
                Open dashboards folder
              </button>
              <button type="button" className="primary" onClick={() => setCreating(true)}>
                New dashboard
              </button>
            </div>
            {data.dashboards.length > 0 && (
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Id</th>
                    <th>Profile</th>
                    <th className="num">Pages</th>
                    <th>File</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {data.dashboards.map(d => (
                    <tr key={d.id}>
                      <td className="strong">{d.name}</td>
                      <td className="mono">{d.id}</td>
                      <td>{d.profile}</td>
                      <td className="num">{d.pages}</td>
                      <td className="mono muted">{d.file}</td>
                      <td className="actions">
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => {
                            sessionStorage.setItem(OPEN_IN_EDITOR, d.id);
                            window.location.hash = '#/editor';
                          }}>
                          Edit
                        </button>{' '}
                        <button type="button" className="danger" disabled={busy === d.id} onClick={() => void remove(d)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {creating && (
            <NewDashboardDialog
              onClose={() => setCreating(false)}
              onCreate={(name, profile) => {
                // The editor makes it with a free id and opens it: widgets next, saved with Save.
                sessionStorage.setItem(CREATE_IN_EDITOR, JSON.stringify({ name, profile }));
                window.location.hash = '#/editor';
              }}
            />
          )}

          {data.problems.length > 0 && (
            <section className="card problems">
              <h2>Skipped files</h2>
              <p className="muted">The server ignores these files until their problems are fixed.</p>
              <ul className="rows">
                {data.problems.map(p => (
                  <li key={p.file}>
                    <span className="strong mono">{p.file}</span>
                    {p.errors.map(e => (
                      <span key={e} className="problem">
                        {e}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
