import type { AdminError } from './api';

/** A failed admin call, with the server's list of problems when it sent one. */
export function ErrorNote({ error }: { error: AdminError }) {
  const hint =
    error.status === 0
      ? 'Is the DeskDash server running?'
      : error.status === 403
        ? 'Open the panel on the computer that runs the server, at http://localhost:<port>/admin.'
        : undefined;
  return (
    <div className="error-note" role="alert">
      <p className="strong">{error.message}</p>
      {error.problems.length > 0 && (
        <ul>
          {error.problems.map(p => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {hint && <p className="muted">{hint}</p>}
    </div>
  );
}
