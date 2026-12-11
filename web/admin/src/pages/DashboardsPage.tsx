import { useState } from 'react';

import type { AdminDashboard, AdminDashboards } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote, Loading } from '../components';
import { useDashboardsChanged } from '../desk';
import { CREATE_IN_EDITOR, OPEN_IN_EDITOR } from './EditorPage';
import { PROFILES } from '../editor/model';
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

  function edit(id: string) {
    sessionStorage.setItem(OPEN_IN_EDITOR, id);
    window.location.hash = '#/editor';
  }

  return (
    <>
      <header className="page-head with-actions">
        <div className="grow">
          <h1>Dashboards</h1>
          <p className="muted">The screens your devices show. Saved changes appear on the devices at once.</p>
        </div>
        {data && (
          <div className="inline">
            <button type="button" className="ghost" title={data.folder} onClick={() => void openFolder()}>
              Open folder
            </button>
            <button type="button" className="primary" onClick={() => setCreating(true)}>
              New dashboard
            </button>
          </div>
        )}
      </header>
      {error && <ErrorNote error={error} />}
      {actionError && <ErrorNote error={actionError} />}
      {loading && !data && !error && <Loading />}
      {data && (
        <>
          <section className="card rows-card">
            {data.dashboards.length === 0 ? (
              <p className="muted">No dashboards yet. New dashboard makes one.</p>
            ) : (
              data.dashboards.map(dashboard => (
                <div className="list-row" key={dashboard.id}>
                  <div className="grow">
                    <button type="button" className="link row-title" onClick={() => edit(dashboard.id)}>
                      {dashboard.name}
                    </button>
                    <div className="muted small-text ellipsis">
                      {[
                        PROFILES.find(p => p.value === dashboard.profile)?.label ?? dashboard.profile,
                        dashboard.pages === 1 ? '1 page' : `${dashboard.pages} pages`,
                      ].join(' · ')}{' '}
                      · <span className="mono" title={`Id: ${dashboard.id}`}>{dashboard.file}</span>
                    </div>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="ghost" onClick={() => edit(dashboard.id)}>
                      Edit
                    </button>
                    <button type="button" className="danger" disabled={busy === dashboard.id} onClick={() => void remove(dashboard)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))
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
            <section>
              <h2>Skipped files</h2>
              <div className="card rows-card problems">
                <p className="muted">The server ignores these files until their problems are fixed.</p>
                {data.problems.map(p => (
                  <div className="list-row problem-row" key={p.file}>
                    <span className="strong mono">{p.file}</span>
                    {p.errors.map(e => (
                      <span key={e} className="problem">
                        {e}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
