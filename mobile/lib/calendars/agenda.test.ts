import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { AreaAccents, PaletteOrder } from '../../constants/theme.ts';
import { ROW_GAP } from '../feeds/feed.ts';
import type { JsonValue } from '../protocol/types';
import { lineOf } from '../rates/rate-card.ts';
import { DAY_GAP, NAME_GAP, agendaCard, calendarColors, calendarKeysOf, dayText, nextOf, planned, readCalendar, whenTexts, type AgendaCard, type Calendar, type CalendarEvent } from './agenda.ts';

/** Local times, so the tests say the same in every time zone. Thursday 24 December 2026, 10:00. */
const at = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();
const NOW = at(24, 10);
const timed = (title: string, start: number, end: number, place: string | null = null): CalendarEvent => ({ title, place, start, end, wholeDay: false });
const whole = (title: string, from: number, until: number): CalendarEvent => ({ title, place: null, start: at(from), end: at(until), wholeDay: true });
const of = (...events: CalendarEvent[]): Calendar => ({ title: 'x', events });
const plan = (...events: CalendarEvent[]) => planned([of(...events)], NOW);
const options = { place: true, format: '24h' } as const;

describe('readCalendar', () => {
  test('takes events at a time and of whole days, the days those of the device', () => {
    const value: JsonValue = {
      at: 1,
      title: 'Home',
      events: [
        { title: 'Christmas', day: '2026-12-24', until: '2026-12-27' },
        { title: 'Dentist', start: at(28, 9) / 1000, end: at(28, 10) / 1000, place: 'Main St 1' },
        { title: 'Ends before it starts', start: 100, end: 50 },
        { title: '', start: 1, end: 2 },
        { title: 'No time' },
        { title: 'Odd day', day: '24.12.2026', until: '2026-12-27' },
        { title: 'No days', day: '2026-12-24', until: '2026-12-24' },
        null,
      ],
    };
    assert.deepEqual(readCalendar(value), {
      title: 'Home',
      events: [whole('Christmas', 24, 27), timed('Dentist', at(28, 9), at(28, 10), 'Main St 1'), timed('Ends before it starts', 100_000, 100_000)],
    });
  });

  test('is null for anything else', () => {
    for (const value of [undefined, null, 5, 'x', [], {}, { events: 'x' }] as (JsonValue | undefined)[]) assert.equal(readCalendar(value), null);
  });
});

describe('the list of all the calendars', () => {
  test('is by day, whole days first, without what is over', () => {
    const events = planned(
      [
        of(timed('Evening', at(24, 18), at(24, 19)), timed('Over', at(24, 8), at(24, 10)), timed('Tomorrow', at(25, 8), at(25, 9))),
        null,
        of(whole('Trip', 20, 28), whole('Yesterday', 23, 24), timed('Going on', at(24, 9), at(24, 11)), timed('Moment', at(24, 10), at(24, 10)), whole('Friday', 25, 26)),
      ],
      NOW,
    );
    assert.deepEqual(events.map(e => [e.title, e.calendar]), [['Trip', 2], ['Going on', 2], ['Moment', 2], ['Evening', 0], ['Friday', 2], ['Tomorrow', 0]]);
  });

  test('the keys come once each, in the order of the slots', () => {
    assert.deepEqual(calendarKeysOf({ calendar3: 'c', value: 'a', calendar2: 'a', other: 'x' }), ['a', 'c']);
    assert.deepEqual(calendarKeysOf({}), []);
  });

  test('every calendar has its own color, the first the one of the widget', () => {
    assert.equal(calendarColors(undefined, 1)[0], AreaAccents.find(a => a.match('calendar.1f0a22b3c4d5.events'))!.color);
    assert.deepEqual(calendarColors(undefined, 5), PaletteOrder.slice(0, 5));
    for (const accent of ['sky', '#112233']) {
      const colors = calendarColors(accent, 5);
      assert.equal(colors[0], accent);
      assert.equal(new Set(colors).size, 5);
    }
  });
});

describe('the next event', () => {
  const next = (...events: CalendarEvent[]) => nextOf(plan(...events), NOW)?.title;
  test('is one at a time today, then a whole day that starts today, then what comes, and last what goes on for days', () => {
    const [trip, holiday, gym, dentist] = [whole('Trip', 20, 30), whole('Holiday', 24, 25), timed('Gym', at(24, 18), at(24, 19)), timed('Dentist', at(26, 9), at(26, 10))];
    assert.equal(next(trip, holiday, gym, dentist), 'Gym');
    assert.equal(next(trip, holiday, dentist), 'Holiday');
    assert.equal(next(trip, dentist), 'Dentist');
    assert.equal(next(trip), 'Trip');
    assert.equal(next(), undefined);
    assert.equal(next(timed('Night shift', at(23, 22), at(24, 12)), gym), 'Night shift');
    assert.equal(next(timed('Conference', at(22, 9), at(26, 17)), gym), 'Gym');
  });
});

test('when an event is, in words', () => {
  const first = (event: CalendarEvent, format: '24h' | '12h' = '24h') => whenTexts(event, NOW, format)[0];
  assert.equal(first(timed('x', at(24, 9), at(24, 11))), 'Now, until 11:00');
  assert.equal(first(timed('x', at(24, 9), at(25))), 'Now, until 00:00', 'midnight is still today');
  assert.equal(first(timed('x', at(24, 9), at(26, 11))), 'Now, until Sat 26 Dec');
  assert.equal(first(timed('x', at(24, 10, 25), at(24, 11))), 'In 25 min, 10:25');
  assert.equal(first(timed('x', at(24, 14, 30), at(24, 15))), 'Today 14:30–15:00');
  assert.equal(first(timed('x', at(24, 14, 30), at(24, 15)), '12h'), 'Today 2:30 PM–3:00 PM');
  assert.equal(first(timed('x', at(24, 14, 30), at(24, 14, 30))), 'Today 14:30');
  assert.equal(first(timed('x', at(25, 9), at(25, 10))), 'Tomorrow 09:00–10:00');
  assert.equal(first(timed('x', at(28, 22), at(29, 6))), 'Mon 28 Dec 22:00, until Tue 29 Dec');
  assert.equal(first(whole('x', 24, 25)), 'Today');
  assert.equal(first(whole('x', 20, 28)), 'Today, until Sun 27 Dec');
  assert.deepEqual(whenTexts(whole('x', 28, 29), NOW, '24h'), ['Mon 28 Dec', '28 Dec']);
  assert.equal(dayText(new Date(2027, 0, 1).getTime(), NOW), 'Fri 1 Jan');
  for (const event of [timed('x', at(25, 9), at(25, 10)), timed('x', at(28, 9), at(28, 10)), timed('x', at(24, 9), at(24, 11)), whole('x', 28, 30)]) {
    const lengths = whenTexts(event, NOW, '24h').map(t => t.length);
    assert.deepEqual(lengths, [...lengths].sort((a, b) => b - a), 'the longest first');
  }
});

/** The height the card's parts take. */
function heightOf(card: AgendaCard, note = false): number {
  const [title, small] = [lineOf(card.font), lineOf(card.small)];
  if (card.look === 'one') return (card.when === undefined ? 0 : small) + card.lines * title + (card.place === undefined ? 0 : small);
  const days = card.days.map(day => small + NAME_GAP + (day.rows.length - 1) * ROW_GAP + day.rows.reduce((sum, row) => sum + row.lines * title + (row.under ? small : 0), 0));
  return days.reduce((sum, h) => sum + h, 0) + (days.length - 1) * DAY_GAP + (note ? ROW_GAP + small : 0);
}

describe('the card', () => {
  const events = plan(
    whole('Christmas', 24, 27),
    timed('Review of the design of the new building with everybody who takes part in it', at(24, 11), at(24, 12), 'Room 5, second floor'),
    ...Array.from({ length: 20 }, (_, i) => timed(`Team meeting ${i}`, at(25 + i, 9), at(25 + i, 10), i % 2 ? 'Room 2' : null)),
  );

  test('never takes more room than there is, at any size', () => {
    for (let width = 50; width <= 900; width += 37) {
      for (let height = 30; height <= 700; height += 23) {
        for (const note of [false, true]) {
          for (const list of [events, events.slice(1, 2), events.slice(0, 1)]) {
            const card = agendaCard({ width, height }, list, { ...options, note }, NOW)!;
            assert.ok(heightOf(card, note && card.look === 'list') <= height, `${width}x${height}: ${heightOf(card)}`);
            if (card.look === 'list') assert.ok(card.days.every(day => day.rows.length > 0));
          }
        }
      }
    }
  });

  test('a bigger one is a list by days with a column of times, a narrow one has them under the titles', () => {
    const wide = agendaCard({ width: 330, height: 260 }, events, options, NOW)!;
    assert.ok(wide.look === 'list' && wide.timeWidth > 0);
    assert.deepEqual(wide.days.slice(0, 2).map(d => d.name), ['Today', 'Tomorrow']);
    assert.deepEqual(wide.days[0].rows.map(r => [r.time, r.under]), [['All day', 'until Sat 26 Dec'], ['11:00', 'Room 5, second floor']]);

    const narrow = agendaCard({ width: 150, height: 260 }, events, options, NOW)!;
    assert.ok(narrow.look === 'list' && narrow.timeWidth === 0);
    assert.deepEqual(narrow.days[0].rows.map(r => [r.time, r.under]), [['', 'until Sat 26 Dec'], ['', '11:00 · Room 5, second floor']]);
  });

  test('a small one is the next event, and the place gives way to a title that can be read', () => {
    const low = agendaCard({ width: 330, height: 50 }, events.slice(2), options, NOW)!;
    assert.ok(low.look === 'one');
    assert.equal(low.when, 'Tomorrow 09:00–10:00');
    const tiny = agendaCard({ width: 62, height: 62 }, events, options, NOW)!;
    assert.ok(tiny.look === 'one' && tiny.when !== undefined);
    assert.equal(tiny.place, undefined);
    const one = agendaCard({ width: 160, height: 110 }, plan(timed('Dentist', at(28, 9), at(28, 10), 'Main St 1')), options, NOW)!;
    assert.ok(one.look === 'one');
    assert.deepEqual([one.when, one.place, one.font], ['Mon 28 Dec 09:00–10:00', 'Main St 1', 22]);
    assert.equal((agendaCard({ width: 160, height: 110 }, plan(timed('Dentist', at(28, 9), at(28, 10), 'Main St 1')), { ...options, place: false }, NOW) as typeof one).place, undefined);
  });

  test('there is none without events', () => assert.equal(agendaCard({ width: 300, height: 300 }, [], options, NOW), undefined));
});
