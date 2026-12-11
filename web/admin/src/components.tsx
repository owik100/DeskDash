import type { AdminError } from './api';

/**
 * What the user does to make a feature work, as a numbered list; web addresses in a step are links (opened in a new
 * tab).
 */
export function SetupSteps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="setup-steps">
      {steps.map(step => (
        <li key={step}>
          {step.split(/(https?:\/\/\S+)/).map((part, i) =>
            /^https?:\/\//.test(part) ? (
              <a key={i} href={part} target="_blank" rel="noreferrer">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </li>
      ))}
    </ol>
  );
}

/** Data or an action that needs setup: the reason, and the steps under "How to set it up". */
export function SetupNote({ reason, steps, open }: { reason?: string; steps?: readonly string[]; open?: boolean }) {
  return (
    <div className="notice setup-note">
      <span>{reason ?? 'This needs a step from you before it works.'}</span>
      {steps && steps.length > 0 && (
        <details open={open}>
          <summary>How to set it up</summary>
          <SetupSteps steps={steps} />
        </details>
      )}
    </div>
  );
}

/** While a page waits for the server's first answer. */
export function Loading() {
  return (
    <p className="muted" role="status">
      Loading…
    </p>
  );
}

/** A failed admin call, with the server's list of problems when it sent one. */
export function ErrorNote({ error }: { error: AdminError }) {
  const hint =
    error.status === 0
      ? 'Is the DeskDash server running?'
      : error.code === 'adminKey'
        ? 'This browser has no admin key yet: see the note at the top of the page.'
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
