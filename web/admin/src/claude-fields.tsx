import { useState } from 'react';

import type { AdminDevices, ClaudeSettings } from './admin-types';
import { AdminError, adminFetch } from './api';
import { ErrorNote } from './components';
import { SETTINGS_ADDRESS } from './sections';
import { useAdmin } from './use-admin';

const STATES: Record<ClaudeSettings['state'], { label: string; badge: string; text: string; button?: string }> = {
  off: { label: 'Off', badge: 'unsupported', text: 'Questions come up only on this PC.', button: 'Turn on' },
  on: { label: 'On', badge: 'available', text: 'Questions also come up on the devices you allowed.' },
  outdated: { label: 'Needs you', badge: 'needsSetup', text: 'DeskDash has changed since. Turn it on again.', button: 'Turn on again' },
  blocked: { label: 'Needs you', badge: 'needsSetup', text: 'All hooks are turned off in the settings of Claude Code (disableAllHooks).' },
  notInstalled: { label: 'Not found', badge: 'unsupported', text: "Claude Code isn't on this PC." },
};

/** On, but no device may answer: the second step, easy to miss. */
const NO_DEVICE = { label: 'One more step', badge: 'needsSetup', text: 'No device may answer yet. Turn on AI questions or AI permissions under Permissions of your phone in' };

/** Whether Claude Code can be answered from devices: a button that adds DeskDash to its settings, or takes it out. */
export function ClaudeFields() {
  const current = useAdmin<ClaudeSettings>('/api/admin/claude');
  const devices = useAdmin<AdminDevices>('/api/admin/devices').data?.devices;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminError>();

  async function turn(on: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      await adminFetch<ClaudeSettings>('/api/admin/claude', { method: 'PUT', json: { on } });
      current.reload();
    } catch (failure) {
      setError(failure instanceof AdminError ? failure : new AdminError(String(failure), 0));
    } finally {
      setBusy(false);
    }
  }

  const saved = current.data;
  if (!saved) return current.error ? <ErrorNote error={current.error} /> : null;
  const nobody = saved.state === 'on' && devices !== undefined && !devices.some(d => d.answersAgents || d.approvesAgents);
  const state = { ...STATES[saved.state], ...(nobody ? NO_DEVICE : {}) };
  return (
    <div className="card setting-rows">
      <div className="setting">
        <div className="grow">
          <div className="setting-label">Answer from devices</div>
          <div className="setting-description" title={`Adds one entry to ${saved.file}`}>
            {state.text} {saved.state === 'on' && <a href="#/devices">Devices</a>}
          </div>
        </div>
        <span className={`badge ${state.badge}`}>{state.label}</span>
        {state.button && (
          <button type="button" className="primary" disabled={busy} onClick={() => void turn(true)}>
            {state.button}
          </button>
        )}
        {saved.state !== 'off' && saved.state !== 'notInstalled' && (
          <button type="button" className="ghost" disabled={busy} onClick={() => void turn(false)}>
            Turn off
          </button>
        )}
      </div>
      {error && <ErrorNote error={error} />}
    </div>
  );
}

/** In the editor, under an AI sessions widget: which devices can answer questions and allow commands, and where to turn on what is missing. */
export function AnswerNote() {
  const { data } = useAdmin<ClaudeSettings>('/api/admin/claude');
  const devices = useAdmin<AdminDevices>('/api/admin/devices').data?.devices;
  if (!data || !devices) return null;
  const answering = devices.filter(d => d.answersAgents).map(d => d.name);
  const approving = devices.filter(d => d.approvesAgents).map(d => d.name);
  const claudeOff = data.state !== 'on' && data.state !== 'notInstalled';
  return (
    <>
      <Who what="Answering questions" devices={answering} />
      <Who what="Allow and Deny" devices={approving} />
      {claudeOff && answering.length + approving.length > 0 && (
        <p className="option-note warning-text">
          Claude Code is off for all of them. <a href={SETTINGS_ADDRESS.sources}>Turn it on in Settings</a>
        </p>
      )}
    </>
  );
}

function Who({ what, devices }: { what: string; devices: string[] }) {
  return devices.length > 0 ? (
    <p className="option-note">
      {what}: on for {devices.join(', ')}. <a href="#/devices">Devices</a>
    </p>
  ) : (
    <p className="option-note warning-text">
      {what}: off for all your devices. <a href="#/devices">Turn it on in Devices → Permissions</a>
    </p>
  );
}
