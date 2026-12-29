import type { JsonValue } from '../protocol/types';

/** The calendars of the demo and of the simulation: made up, the same plans every week. */
interface DemoCalendar {
  id: string;
  name: string;
  host: string;
  key: string;
  plans: readonly DemoPlan[];
}

interface DemoPlan {
  title: string;
  /** The days of the week, 0 (Sunday) to 6. */
  on: readonly number[];
  /** Hours from midnight, 9.5 for 9:30; left out: the whole day. */
  from?: number;
  to?: number;
  /** Days it takes when it is of whole days. */
  days?: number;
  place?: string;
}

const WORKDAYS = [1, 2, 3, 4, 5];

const calendar = (id: string, name: string, host: string, plans: readonly DemoPlan[]): DemoCalendar => ({ id, name, host, key: `calendar.${id}.events`, plans });

export const DEMO_CALENDARS: readonly DemoCalendar[] = [
  calendar('00000000c001', 'Home', 'calendar.example', [
    { title: 'Swimming', on: [1, 4], from: 18, to: 19, place: 'City pool' },
    { title: 'Piano lesson', on: [2], from: 17.5, to: 18.25 },
    { title: 'Dinner with Anna', on: [3, 5], from: 19.5, to: 21.5, place: 'Harbour Kitchen' },
    { title: 'Farmers’ market', on: [6], from: 9, to: 11, place: 'Old Square' },
    { title: 'Lunch at the grandparents’', on: [0], from: 13, to: 16 },
  ]),
  calendar('00000000c002', 'Work', 'work.example', [
    { title: 'Team meeting', on: WORKDAYS, from: 9.5, to: 9.75, place: 'Room 2' },
    { title: 'Review of the new design', on: [2, 4], from: 11, to: 12, place: 'Room 5' },
    { title: 'Call with the Tokyo office', on: [1, 3], from: 14, to: 14.75 },
    { title: 'Plans for the next week', on: [5], from: 15, to: 16 },
  ]),
  calendar('00000000c003', 'Days to remember', 'days.example', [
    { title: 'Weekend away', on: [6], days: 2 },
    { title: 'Recycling day', on: [3] },
  ]),
];

const two = (n: number) => String(n).padStart(2, '0');
const dayText = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** The plans at second `t` for the key of a demo calendar, as the server's CalendarReport; undefined for any other key. */
export function demoCalendar(key: string, t: number): JsonValue | undefined {
  const found = DEMO_CALENDARS.find(c => c.key === key);
  if (!found) return undefined;
  const now = new Date(t * 1000);
  const events: { [name: string]: JsonValue }[] = [];
  // From last month to the third after this one, as the server does; a day earlier, for a weekend that goes on into it.
  const [from, until] = [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth() + 4, 1)];
  for (let i = 0; ; i++) {
    const at = (hours: number, later = 0) => new Date(from.getFullYear(), from.getMonth(), i + later, Math.floor(hours), (hours % 1) * 60);
    const day = at(0);
    if (day >= until) break;
    for (const { title, on, from: start, to: end, days = 1, place } of found.plans) {
      if (!on.includes(day.getDay())) continue;
      if (start === undefined || end === undefined) {
        events.push({ title, day: dayText(day), until: dayText(at(0, days)) });
      } else {
        events.push({ title, start: at(start).getTime() / 1000, end: at(end).getTime() / 1000, ...(place ? { place } : {}) });
      }
    }
  }
  return { at: Math.floor(t / 900) * 900, title: found.name, from: dayText(from), until: dayText(until), events };
}
