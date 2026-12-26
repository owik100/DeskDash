import type { DashboardWidget } from '@protocol/types';

import { CALENDAR_SLOTS, calendarColors, calendarKeysOf } from '../../../../mobile/lib/calendars/agenda.ts';
import { isPaletteName } from '../../../../mobile/lib/protocol/widget-kinds.ts';
import type { CalendarChoice } from '../admin-types';
import { setCalendars } from './model';
import { SourceFields } from './SourceFields';

/** The calendars of a calendar widget with their colors, and where to find the address of one. */
export function CalendarFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const keys = calendarKeysOf(widget.bind);
  const accent = typeof widget.config?.accent === 'string' ? widget.config.accent : undefined;
  const colors = calendarColors(accent, keys.length).map(color => (isPaletteName(color) ? `var(--${color})` : color));
  return (
    <SourceFields<CalendarChoice>
      api="/api/admin/calendars"
      one="calendar"
      many="calendars"
      keys={keys}
      most={CALENDAR_SLOTS.length}
      optional
      onChange={next => onChange(setCalendars(widget, next))}
      hostOf={hostOf}
      problemOf={problemOf}
      dotOf={i => colors[i]}
      placeholder="iCal address"
      addressLabel="Address of a calendar in the iCal (ICS) format"
      removeText="Widgets that show it on any dashboard get no events from it until you add it again."
      help={
        <>
          The address of a calendar in the iCal (ICS) format. Whoever has it can read the calendar, so your PC keeps it encrypted and shows it to nobody, not even here. It reads the calendar every 15 minutes while a device or this editor shows it.
          <details className="source-manage">
            <summary>Where to find it</summary>
            <ul className="source-help">
              <li>
                <b>Google:</b> on a computer, Settings of the calendar → Integrate calendar → Secret address in iCal format.
              </li>
              <li>
                <b>Outlook on the web:</b> Settings → Calendar → Shared calendars → Publish a calendar, then the ICS link. A company or a school may have turned it off.
              </li>
              <li>
                <b>iCloud:</b> on icloud.com/calendar, share the calendar, turn on Public Calendar and copy the link.
              </li>
            </ul>
          </details>
        </>
      }>
      {keys.length === 0 && <span className="muted small">Without a calendar the widget is a plain page of the month or the week.</span>}
    </SourceFields>
  );
}

const hostOf = (calendar: CalendarChoice) => calendar.host;
const problemOf = (calendar: CalendarChoice) => (calendar.lost ? 'Add it again: its address was saved on another PC or by another user.' : undefined);
