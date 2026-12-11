import type { AdminStatus } from '../admin-types';
import { ErrorNote, Loading } from '../components';
import { featureName, formatAgo, formatDuration } from '../format';
import { useAdmin } from '../use-admin';

const STATE_LABELS = { available: 'Available', needsSetup: 'Needs setup', unsupported: 'Unsupported' } as const;

export function StatusPage() {
  const { data, error, loading } = useAdmin<AdminStatus>('/api/admin/status', 5_000);

  return (
    <>
      <header className="page-head">
        <h1>Status</h1>
        <p className="muted">Refreshes every 5 seconds.</p>
      </header>
      {error && <ErrorNote error={error} />}
      {loading && !data && !error && <Loading />}
      {data && (
        <div className="grid">
          <section className="card">
            <h2>Server</h2>
            <dl className="facts">
              <dt>Version</dt>
              <dd>{data.version}</dd>
              <dt>Running for</dt>
              <dd>{formatDuration(data.uptimeSeconds)}</dd>
              <dt>Platform</dt>
              <dd>
                {data.platform}
                {data.elevated ? ', as administrator' : ''}
              </dd>
              <dt>Listening on</dt>
              <dd>{data.listening.length > 0 ? data.listening.join(', ') : '—'}</dd>
              <dt>Data folder</dt>
              <dd className="mono">{data.dataFolder}</dd>
            </dl>
          </section>

          <section className="card">
            <h2>Connected devices</h2>
            {data.devices.length === 0 ? (
              <p className="muted">None right now.</p>
            ) : (
              <ul className="rows">
                {data.devices.map(d => (
                  <li key={`${d.device}-${d.connectedAt}`}>
                    <span className="strong">{d.device}</span>
                    <span className="muted">
                      {d.address ?? 'unknown address'} · connected {formatAgo(d.connectedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2>Features on this computer</h2>
            <ul className="rows">
              {data.features.map(f => (
                <li key={f.feature}>
                  <span className="row-line">
                    <span className="strong">{featureName(f.feature)}</span>
                    <span className={`badge ${f.state}`}>{STATE_LABELS[f.state]}</span>
                  </span>
                  {f.reason && <span className="muted">{f.reason}</span>}
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <h2>Dashboards</h2>
            <p>
              {data.dashboards.count} {data.dashboards.count === 1 ? 'dashboard' : 'dashboards'}
              {data.dashboards.problems.length > 0 && (
                <>
                  , <a href="#/dashboards">{data.dashboards.problems.length} skipped with problems</a>
                </>
              )}
              .
            </p>
          </section>
        </div>
      )}
    </>
  );
}
