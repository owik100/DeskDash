import { useEffect } from 'react';

import type { YouTubeSettings } from './admin-types';
import { ErrorNote, SetupSteps } from './components';
import { Setting } from './data-source-fields';
import { useAdmin } from './use-admin';

const STEPS = [
  'Open https://console.cloud.google.com/projectcreate and sign in with your Google account. Create a project with any name, for example DeskDash.',
  'Open https://console.cloud.google.com/apis/library/youtube.googleapis.com with that project chosen at the top, and click Enable.',
  'Open https://console.cloud.google.com/apis/credentials and choose Create credentials → API key. If Google asks what the key may be used for, choose YouTube Data API v3.',
  'Copy the key, paste it here and save.',
];

/**
 * The user's own key of the YouTube Data API, saved with the page's Save (the page keeps what is typed); the server
 * tries it first and saves only one that works. It never gives the key back, so the field only says that one is saved.
 */
export function YouTubeFields({
  draft,
  onChange,
  saves,
}: {
  /** What is typed and not saved yet; "": the saved key is removed. */
  draft: string | undefined;
  onChange: (draft: string | undefined) => void;
  /** Counts the saves: after one the state is read again. */
  saves: number;
}) {
  const { data: saved, error, reload } = useAdmin<YouTubeSettings>('/api/admin/youtube');
  useEffect(() => {
    if (saves > 0) reload();
  }, [saves, reload]);

  if (!saved) return error ? <ErrorNote error={error} /> : null;

  const removed = draft === '';
  return (
    <div className="card setting-rows">
      <Setting id="youTubeKey" label="API key" description="Your own, free from Google. It is kept encrypted on this PC and goes only to YouTube.">
        <div className="inline">
          <input
            id="youTubeKey"
            type="password"
            className="input"
            autoComplete="off"
            maxLength={200}
            value={draft ?? ''}
            placeholder={removed ? 'Removed when you save' : saved.hasKey ? 'Saved' : 'None'}
            onChange={e => onChange(e.target.value.trim() || undefined)}
          />
          {saved.hasKey && !removed && (
            <button type="button" className="ghost" onClick={() => onChange('')}>
              Forget
            </button>
          )}
        </div>
      </Setting>
      <details className="setting setting-more block-details" open={!saved.hasKey}>
        <summary>How to get a key</summary>
        <SetupSteps steps={STEPS} />
        <p className="muted">
          Google asks for no payment for it, and DeskDash uses about 1% of what a key may ask in a day. By using it you agree to the{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
            YouTube Terms of Service
          </a>
          ; Google&apos;s{' '}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
            Privacy Policy
          </a>{' '}
          says what it does with the requests.
        </p>
      </details>
    </div>
  );
}
