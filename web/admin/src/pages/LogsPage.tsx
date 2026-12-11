import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { AdminLogs, AdminSettings, LogEntry } from '../admin-types';
import { AdminError, adminFetch } from '../api';
import { ErrorNote } from '../components';
import { addLines, clockTime, filterLines, MAX_LINES, PROBLEM_LEVELS, shortSource } from '../logs-view';

/** How often the tab asks for new lines while it is visible, and while the browser tab is in the background. */
const POLL_MS = 1_000;
const HIDDEN_POLL_MS = 5_000;

/**
 * The server's log, live: the last lines the server keeps in memory, new ones every second. Also whether the log
 * goes to a file in the data folder ("Logs:WriteToFile").
 */
export function LogsPage() {
  const [lines, setLines] = useState<LogEntry[]>([]);
  const [logs, setLogs] = useState<Omit<AdminLogs, 'entries'>>();
  const [error, setError] = useState<AdminError>();
  const [paused, setPaused] = useState(false);
  const [missed, setMissed] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const last = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  // Follows new lines while scrolled to the bottom; scrolling up to read stops it.
  const atBottom = useRef(true);

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const answer = await adminFetch<AdminLogs>(`/api/admin/logs?after=${last.current}`);
        if (stopped) return;
        const { entries, ...rest } = answer;
        // A gap only matters once lines are shown; the first answer leaves the oldest out on purpose.
        if (answer.missed && last.current > 0) setMissed(true);
        last.current = answer.last;
        setLines(shown => addLines(shown, entries));
        setLogs(rest);
        setError(undefined);
      } catch (failure) {
        if (!stopped) setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
      }
      if (!stopped) timer = window.setTimeout(poll, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
    };

    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [paused]);

  const shown = useMemo(() => filterLines(lines, { problemsOnly, text }), [lines, problemsOnly, text]);

  useLayoutEffect(() => {
    const element = list.current;
    if (element && atBottom.current) element.scrollTop = element.scrollHeight;
  }, [shown]);

  async function setWriteToFile(on: boolean) {
    setSaving(true);
    try {
      const answer = await adminFetch<AdminSettings>('/api/admin/settings', { method: 'PUT', json: { logs: { writeToFile: on } } });
      setLogs(current => (current ? { ...current, writeToFile: answer.settings.logs.writeToFile } : current));
      setError(undefined);
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setSaving(false);
    }
  }

  async function openFolder() {
    setError(undefined);
    try {
      await adminFetch('/api/admin/logs/folder/open', { method: 'POST' });
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    }
  }

  return (
    <>
      <header className="page-head with-actions">
        <div className="grow">
          <h1>Logs</h1>
          <p className="muted">The last {MAX_LINES} lines, live.</p>
        </div>
        <button type="button" className="ghost" title={logs?.folder} onClick={() => void openFolder()}>
          Open folder
        </button>
      </header>

      {error && <ErrorNote error={error} />}

      <section className="card setting-rows">
        <div className="setting">
          <div className="grow">
            <label className="setting-label" htmlFor="writeToFile">
              Write the log to a file
            </label>
            <div className="setting-description">
              {logs?.writeToFile === false ? (
                'Off: the log is only here and in the console, and is gone when the server stops.'
              ) : (
                <>
                  One file a day, kept 7 days, in <span className="mono">{logs?.folder ?? 'logs'}</span>
                  {logs?.file ? (
                    <>
                      {' '}
                      (today: <span className="mono">{logs.file.slice(logs.folder.length + 1)}</span>)
                    </>
                  ) : null}
                  .
                </>
              )}
            </div>
          </div>
          <input
            id="writeToFile"
            type="checkbox"
            className="switch"
            checked={logs?.writeToFile ?? true}
            disabled={!logs || saving}
            onChange={e => void setWriteToFile(e.target.checked)}
          />
        </div>
      </section>

      <section className="card logs">
        <div className="logs-tools">
          <input
            className="input logs-find"
            type="search"
            placeholder="Find…"
            value={text}
            aria-label="Find in the log"
            onChange={e => setText(e.target.value)}
          />
          <div className="segments" role="radiogroup" aria-label="Lines">
            <button type="button" role="radio" aria-checked={!problemsOnly} className={problemsOnly ? undefined : 'on'} onClick={() => setProblemsOnly(false)}>
              All
            </button>
            <button type="button" role="radio" aria-checked={problemsOnly} className={problemsOnly ? 'on' : undefined} onClick={() => setProblemsOnly(true)}>
              Warnings and errors
            </button>
          </div>
          <span className="logs-spacer" />
          <span className="muted small-text">
            {paused ? 'Paused · ' : ''}
            {shown.length === lines.length ? `${lines.length} lines` : `${shown.length} of ${lines.length} lines`}
          </span>
          <button type="button" className="ghost" onClick={() => setPaused(p => !p)}>
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            className="ghost quiet"
            onClick={() => {
              setLines([]);
              setMissed(false);
            }}>
            Clear
          </button>
        </div>
        {missed && (
          <p className="logs-missed warning-text small-text">
            Some lines came and went while this tab was paused or away: the file has them all.
          </p>
        )}
        <div
          ref={list}
          className="log-list mono"
          role="log"
          aria-live="off"
          onScroll={e => {
            const element = e.currentTarget;
            atBottom.current = element.scrollTop + element.clientHeight >= element.scrollHeight - 24;
          }}>
          {shown.length === 0 ? (
            <p className="muted log-empty">{lines.length === 0 ? 'No lines yet.' : 'No line matches.'}</p>
          ) : (
            shown.map(line => (
              <div key={line.id} className={`log-line ${line.level}${PROBLEM_LEVELS.has(line.level) ? ' problem' : ''}`}>
                <span className="log-time">{clockTime(line.time)}</span>
                <span className="log-level">{line.level}</span>
                <span className="log-source" title={line.category}>
                  {shortSource(line.category)}
                </span>
                <span className="log-message">
                  {line.message}
                  {line.exception && (
                    <details>
                      <summary>Exception</summary>
                      <pre>{line.exception}</pre>
                    </details>
                  )}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
