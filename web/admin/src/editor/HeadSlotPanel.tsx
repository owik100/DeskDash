import type { DashboardHead } from '@protocol/types';
import { HeadKinds, findHeadKind } from '@protocol/head-kinds';

/**
 * The side panel of the head slot, the small widget in the phone's top bar: None, or one of the kinds the phone app
 * knows. A kind the app does not know (set by a newer panel) shows as an extra checked option, so it stays visible
 * until another is chosen.
 */
export function HeadSlotPanel({
  head,
  onChange,
}: {
  head: DashboardHead | undefined;
  onChange: (kind: string | undefined) => void;
}) {
  const unknown = head && !findHeadKind(head.kind) ? head.kind : undefined;

  return (
    <section className="card side-card">
      <h2>Head slot</h2>
      <p className="muted small">
        A small widget in the top bar, after the connection dot. It shows data of the device itself, on every page.
      </p>
      <div role="radiogroup" aria-label="Head slot">
        <label className="check">
          <input type="radio" name="head-kind" checked={head === undefined} onChange={() => onChange(undefined)} />
          <span>
            <span className="strong">None</span>
          </span>
        </label>
        {HeadKinds.map(k => (
          <label key={k.kind} className="check">
            <input type="radio" name="head-kind" checked={head?.kind === k.kind} onChange={() => onChange(k.kind)} />
            <span>
              <span className="strong">{k.name}</span>
              <br />
              <span className="muted small">{k.description}</span>
            </span>
          </label>
        ))}
        {unknown !== undefined && (
          <label className="check">
            <input type="radio" name="head-kind" checked readOnly />
            <span>
              <span className="strong">Unknown ({unknown})</span>
            </span>
          </label>
        )}
      </div>
    </section>
  );
}
