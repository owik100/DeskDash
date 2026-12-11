import { useEffect, useRef, useState } from 'react';

import { Field } from './fields';
import { PROFILES } from './model';

/**
 * A window over the page for a new dashboard: its name and the screen it is made for. Create hands them on (the
 * editor then opens it, not saved until Save); Cancel, Escape or a click on Create closes it.
 */
export function NewDashboardDialog({
  onCreate,
  onClose,
}: {
  onCreate: (name: string, profile: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [profile, setProfile] = useState<string>(PROFILES[0].value);

  useEffect(() => {
    // Effects run twice in development (StrictMode): a window that is already open can't open again.
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="dialog new-dashboard" onClose={onClose} aria-labelledby="new-dashboard-title">
      <form
        method="dialog"
        onSubmit={event => {
          event.preventDefault();
          if (!name.trim()) return;
          onCreate(name.trim(), profile);
          dialog.current?.close();
        }}>
        <h2 id="new-dashboard-title">New dashboard</h2>
        <Field label="Name">
          <input className="input" value={name} autoFocus maxLength={100} onChange={event => setName(event.target.value)} />
        </Field>
        <Field label="Screen" hint="The grid fits this kind of screen; it can be changed later in the editor.">
          <select className="input" value={profile} onChange={event => setProfile(event.target.value)}>
            {PROFILES.map(p => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="save-actions">
          <button type="button" className="ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!name.trim()}>
            Create
          </button>
        </div>
      </form>
    </dialog>
  );
}
