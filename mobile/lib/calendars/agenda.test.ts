import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { AreaAccents, PaletteOrder } from '../../constants/theme.ts';
import { ROW_GAP } from '../feeds/feed.ts';
import type { JsonValue } from '../protocol/types';
import { lineOf } from '../rates/rate-card.ts';
import { DAY_GAP, DOTS_ABOVE, DOT_GAP, NAME_GAP, PART_GAP, agendaCard, calendarColors, calendarKeysOf, canPick, dayCard, dayOf, dayOnPage, dayText, knownDays, pageAt, pageDay, pageCard, nextOf, planned, plansOf, readCalendar, todayCard, weekOf, weeksOf, whenTexts, withPast, type AgendaCard, type Calendar, type CalendarEvent } from './agenda.ts';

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

describe('the month', () => {
  const calendars = [of(timed('Over', at(3, 9), at(3, 10)), timed('Dentist', at(28, 9), at(28, 10), 'Main St 1'), timed('Night', at(29, 22), at(30))), null, of(whole('Trip', 26, 29), timed('Party', at(31, 20), at(32, 3)))];
  const all = withPast(calendars);
  const next = planned(calendars, NOW);
  const month = { ...options, span: 'month', weekStart: 'monday', marks: true } as const;

  test('has every day once, under its weekday, with the calendars that have something on it', () => {
    for (let m = 0; m < 14; m++) {
      const now = new Date(2026, m, 15, 12).getTime();
      for (const start of ['monday', 'sunday'] as const) {
        const weeks = weeksOf([], now, start);
        assert.ok(weeks.every(week => week.length === 7) && weeks.length >= 4 && weeks.length <= 6);
        weeks.forEach(week => week.forEach((day, i) => day && assert.equal(new Date(day.day).getDay(), start === 'monday' ? (i + 1) % 7 : i)));
        assert.deepEqual(weeks.flat().flatMap(day => day?.number ?? []), Array.from({ length: new Date(2026, m + 1, 0).getDate() }, (_, i) => i + 1));
      }
    }
    const busy = weeksOf(all, NOW, 'monday').flat().flatMap(day => (day && day.calendars.length > 0 ? [[day.number, ...day.calendars]] : []));
    assert.deepEqual(busy, [[3, 0], [26, 2], [27, 2], [28, 0, 2], [29, 0], [31, 2]], 'one that ends at midnight is not on the next day');
  });

  test('never takes more room than there is, at any size and in a month of six weeks', () => {
    const august = new Date(2026, 7, 5, 12).getTime();
    for (const [now, span] of [[NOW, 'month'], [august, 'month'], [NOW, 'week']] as const) {
      for (let width = 50; width <= 900; width += 31) {
        for (let height = 30; height <= 700; height += 19) {
          for (const [note, marks] of [[false, true], [true, true], [false, false]]) {
            const card = pageCard({ width, height }, all, marks ? next : [], { ...month, span, note, marks }, now);
            if (!card) {
              assert.ok(width < 7 * 18 || height < (span === 'week' ? 31 : 14 + 6 * 17) + (note ? 27 : 0), `${width}x${height} has room for a ${span}`);
              continue;
            }
            const grid = { width: card.cell.width * 7, height: (card.head > 0 ? lineOf(card.head) + NAME_GAP : 0) + lineOf(card.small) + card.weeks.length * card.cell.height };
            const list = card.list ? heightOf(card.list) : 0;
            assert.ok(list <= card.room.height || !card.list);
            const bottom = note ? lineOf(card.small) : 0;
            const [w, h] = !card.list ? [grid.width, grid.height] : card.at === 'beside' ? [grid.width + PART_GAP.beside + card.room.width, Math.max(grid.height, card.drop + card.room.height)] : [grid.width, grid.height + PART_GAP.under + list];
            assert.ok(w <= width && h + bottom <= height, `${width}x${height}: ${w}x${h}`);
            assert.ok(card.disc < card.cell.width && card.disc + (marks ? DOTS_ABOVE + card.dot : 0) < card.cell.height);
            // Two digits have room around them in the circle, but in the smallest cells.
            if (card.cell.width >= 21 && card.cell.height >= 23) assert.ok(card.disc >= card.font * 1.65, `${width}x${height}: ${card.disc} for ${card.font}`);
            if (marks) assert.ok(card.dots >= 3 && card.dots * (card.dot + DOT_GAP) - DOT_GAP <= card.cell.width);
            else assert.equal(card.dots, 0);
          }
        }
      }
    }
  });

  test('has what comes next under it on a high card and beside it on a wide one, and nothing on a small one', () => {
    const [high, wide, small] = [{ width: 334, height: 330 }, { width: 700, height: 250 }, { width: 148, height: 148 }].map(room => pageCard(room, all, next, month, NOW)!);
    assert.deepEqual([high.at, high.list?.days[0].rows[0].event.title], ['under', 'Trip']);
    assert.deepEqual([wide.at, wide.list !== undefined], ['beside', true]);
    assert.deepEqual([small.list, small.name, small.weekdays.join('')], [undefined, 'December 2026', 'MTWTFSS']);
    assert.equal(pageCard({ width: 148, height: 54 }, all, next, month, NOW), undefined, 'the next event is shown instead');
    assert.equal(pageCard({ width: 334, height: 330 }, [], [], month, NOW)!.list, undefined, 'a month without plans is still shown');
  });

  test('is today\'s date on a card too small for it, whole or shorter', () => {
    const texts = [{ width: 334, height: 54 }, { width: 148, height: 54 }, { width: 62, height: 62 }].map(room => {
      const card = todayCard(room, NOW);
      assert.ok(lineOf(card.small) + lineOf(card.font) <= room.height + 1, `${room.width}`);
      return [card.weekday, card.date];
    });
    assert.deepEqual(texts, [['Thursday', '24 December'], ['Thursday', '24 December'], ['Thursday', '24']]);
  });
});

describe('a bigger card', () => {
  const august = new Date(2026, 7, 5, 9).getTime();
  const calendars = [of(...Array.from({ length: 12 }, (_, i) => timed(`Review of the plans ${i}`, at(24 + i, 11), at(24 + i, 12), 'Room 5')), whole('Trip', 24, 27))];
  const next = planned(calendars, NOW);
  /** The first size where a card that is wider or higher has no longer what a smaller one had. */
  const lost = (has: (room: { width: number; height: number }) => boolean) => {
    const had = new Set<string>();
    for (let width = 50; width <= 820; width += 7) {
      for (let height = 40; height <= 400; height += 5) {
        const before = had.has(`${width - 7}x${height}`) || had.has(`${width}x${height - 5}`);
        const now = has({ width, height });
        if (before && !now) return `${width}x${height}`;
        if (now) had.add(`${width}x${height}`);
      }
    }
    return undefined;
  };

  test('never loses the month, the week or the list a smaller one has', () => {
    for (const now of [NOW, august]) {
      for (const span of ['month', 'week'] as const) {
        for (const marks of [true, false]) {
          for (const note of [true, false]) {
            assert.equal(lost(room => pageCard(room, marks ? withPast(calendars) : [], marks ? next : [], { ...options, span, weekStart: 'monday', marks, note }, now) !== undefined), undefined, `${span}, ${marks}, ${note}`);
          }
        }
      }
    }
    for (const place of [true, false]) assert.equal(lost(room => agendaCard(room, next, { ...options, place }, NOW)?.look === 'list'), undefined);
  });
});

describe('the week', () => {
  const week = { ...options, span: 'week', weekStart: 'monday', marks: true } as const;
  const plan = [of(timed('Dentist', at(26, 9), at(26, 10)), whole('Trip', 31, 34))];

  test('has seven days from Monday or Sunday, also over the end of a month, with their dots', () => {
    assert.deepEqual(weekOf(withPast(plan), NOW, 'monday').map(d => [d.number, d.calendars.length]), [[21, 0], [22, 0], [23, 0], [24, 0], [25, 0], [26, 1], [27, 0]]);
    assert.deepEqual(weekOf([], NOW, 'sunday').map(d => d.number), [20, 21, 22, 23, 24, 25, 26]);
    const card = pageCard({ width: 334, height: 80 }, withPast(plan), [], week, at(30, 12))!;
    assert.deepEqual(card.weeks[0].map(d => [d!.number, d!.calendars.length]), [[28, 0], [29, 0], [30, 0], [31, 1], [1, 1], [2, 1], [3, 0]]);
    assert.equal(card.name, 'Dec 2026 – Jan 2027');
    assert.deepEqual(card.weekdays, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });

  test('fits a low card, and has what comes next under it on a higher one', () => {
    const low = pageCard({ width: 148, height: 54 }, withPast(plan), planned(plan, NOW), week, NOW)!;
    assert.deepEqual([low.weeks.length, low.list, low.weekdays.join('')], [1, undefined, 'MTWTFSS']);
    const high = pageCard({ width: 334, height: 240 }, withPast(plan), planned(plan, NOW), week, NOW)!;
    assert.deepEqual([high.at, high.list?.days[0].rows[0].event.title], ['under', 'Dentist']);
  });
});

describe('the plans of a day', () => {
  const calendars = [
    of(timed('Breakfast', at(24, 8), at(24, 9), 'Kitchen'), timed('Call', at(24, 9, 30), at(24, 11)), timed('Night train', at(24, 22), at(25, 6)), whole('Trip', 23, 26)),
    of(timed('Dentist', at(28, 9), at(28, 10), 'Main St 1')),
  ];
  const all = withPast(calendars);
  const rowsOf = (day: number, width = 300) => dayCard({ width, height: 300 }, all, at(day), options, NOW).days[0].rows.map(r => [r.event.title, r.time, r.under, r.over === true]);

  test('are all that touch it, whole days first, what is over today too', () => {
    assert.deepEqual(plansOf(all, at(24)).map(e => e.title), ['Trip', 'Breakfast', 'Call', 'Night train']);
    assert.deepEqual(rowsOf(24), [
      ['Trip', 'All day', 'until Fri 25 Dec', false],
      ['Breakfast', '08:00', 'until 09:00 · Kitchen', true],
      ['Call', 'Now', 'until 11:00', false],
      ['Night train', '22:00', 'until Fri 25 Dec', false],
    ]);
    assert.deepEqual(rowsOf(25), [['Trip', 'All day', '', false], ['Night train', '', 'until 06:00', false]]);
    assert.deepEqual(rowsOf(28, 150), [['Dentist', '', '09:00 · until 10:00 · Main St 1', false]]);
    const free = dayCard({ width: 300, height: 300 }, all, at(30), options, NOW);
    assert.deepEqual([free.days[0].name, free.days[0].rows, free.more], ['Wed 30 Dec', [], 0]);
  });

  test('never take more room than there is, and count the ones that do not fit', () => {
    const many = withPast([of(...Array.from({ length: 9 }, (_, i) => timed(`A long talk about the plan number ${i}`, at(24, 9 + i), at(24, 10 + i), 'Room 5')))]);
    for (const note of [false, true]) {
      for (let width = 126; width <= 820; width += 7) {
        for (let height = note ? 60 : 40; height <= 500; height += 5) {
          const card = dayCard({ width, height }, many, at(24), { ...options, note }, NOW);
          const [day] = card.days;
          const small = lineOf(card.small);
          const rows = day.rows.map(r => r.lines * lineOf(card.font) + (r.under ? small : 0));
          const used = small + NAME_GAP + rows.reduce((a, b) => a + b, 0) + ROW_GAP * (rows.length - 1) + (note ? small + ROW_GAP : 0);
          assert.ok(day.rows.length > 0 && used <= height, `${width}x${height}: ${day.rows.length} rows, ${used}`);
          assert.equal(day.rows.length + card.more!, 9);
          assert.equal(day.name, card.more ? `Today · ${card.more} more` : 'Today');
          assert.ok(day.rows.every(r => /\d:\d\d|Now/.test(r.time + r.under)), `${width}x${height}: the times stay`);
        }
      }
    }
  });

  test('stand in for what comes next, or for the whole page where that shows more', () => {
    const week = { ...options, span: 'week', weekStart: 'monday', marks: true } as const;
    const where = (width: number, height: number, day: number) => {
      const room = { width, height };
      const page = pageCard(room, all, planned(calendars, NOW), week, NOW)!;
      const { whole, card } = dayOnPage(page, room, all, at(day), options, NOW);
      return [page.list !== undefined, whole, card.more];
    };
    assert.deepEqual(where(334, 330, 24), [true, false, 0]);
    assert.deepEqual(where(334, 80, 24), [false, true, 1]);
    assert.deepEqual(dayCard({ width: 140, height: 60 }, all, at(25), options, NOW).days[0].rows.map(r => r.time), ['All day', '–06:00']);
    assert.deepEqual(where(334, 180, 24), [true, true, 0], 'not all four fit under the week');
    assert.deepEqual(where(334, 180, 27), [true, false, 0]);
  });

  test('can be chosen where a day is big enough for a finger', () => {
    assert.ok(canPick({ cell: { width: 22, height: 18 } }));
    assert.ok(!canPick({ cell: { width: 21, height: 30 } }) && !canPick({ cell: { width: 40, height: 17 } }));
    assert.equal(dayOf(at(24, 13)), at(24));
  });
});

describe('another page', () => {
  const calendars = [of(timed('Dentist', at(28, 9), at(28, 10), 'Main St 1'), timed('Review', at(35, 11), at(35, 12)), whole('Trip', 30, 34), timed('Last month', at(-10, 9), at(-10, 10)))];
  const all = withPast(calendars);
  const month = { ...options, span: 'month', weekStart: 'monday', marks: true } as const;
  const base = (width: number, height: number, span: 'month' | 'week' = 'month', now = NOW) => pageCard({ width, height }, all, planned(calendars, now), { ...month, span }, now)!;

  test('is named by the first of its month, also from the 31st, or by its week', () => {
    assert.deepEqual([1, 2, -1].map(page => new Date(pageDay('month', page, at(31, 12))).toDateString()), ['Fri Jan 01 2027', 'Mon Feb 01 2027', 'Sun Nov 01 2026']);
    assert.equal(pageDay('week', 1, NOW), at(31));
    const card = base(334, 330);
    assert.deepEqual([card.name, pageAt(card, 1, all, month, NOW).name, pageAt(card, -12, all, month, NOW).name], ['December 2026', 'January 2027', 'December 2025']);
    assert.equal(pageAt(base(334, 80, 'week'), 1, all, month, NOW).name, 'Dec 2026 – Jan 2027');
  });

  test('has the plans of its days in place of what comes next, one that began before under the first', () => {
    const rows = (page: number, width = 334, height = 340) => pageAt(base(width, height), page, all, month, NOW).list?.days.map(d => [d.name, ...d.rows.map(r => `${r.time} ${r.event.title} ${r.under}`)]);
    assert.deepEqual(rows(1), [['Fri 1 Jan', 'All day Trip until Sat 2 Jan'], ['Mon 4 Jan', '11:00 Review ']]);
    assert.deepEqual(rows(-1), [['Fri 20 Nov', '09:00 Last month ']]);
    assert.deepEqual(rows(3), []);
    assert.equal(rows(1, 160, 140), undefined, 'a small card has only the days');
  });

  test('leaves everything in its place at any size, with four to six weeks', () => {
    // From August 2026 (six weeks) to a February of four.
    for (const now of [NOW, new Date(2026, 7, 5, 9).getTime(), new Date(2027, 1, 10, 9).getTime()]) {
      for (let width = 126; width <= 820; width += 31) {
        for (let height = 116; height <= 500; height += 23) {
          const card = pageCard({ width, height }, all, planned(calendars, now), month, now);
          if (!card) continue;
          for (let page = -7; page <= 7; page++) {
            const other = pageAt(card, page, all, month, now);
            assert.ok(other.cell.height * other.weeks.length <= card.high && other.cell.height >= 14, `${width}x${height} page ${page}: ${other.cell.height}`);
            assert.ok(other.disc > 0 && other.disc + DOTS_ABOVE + other.dot <= other.cell.height);
            assert.deepEqual([other.at, other.room, other.head, other.arrow, other.high, other.list === undefined], [card.at, card.room, card.head, card.arrow, card.high, card.list === undefined]);
          }
        }
      }
    }
  });

  test('says which days all the calendars know', () => {
    const [a, b] = [{ ...of(), from: at(1), until: at(60) }, { ...of(), from: at(-29), until: at(40) }];
    assert.deepEqual(knownDays([a, null, b]), { from: at(1), until: at(40) });
    assert.deepEqual(knownDays([of()]), { from: -Infinity, until: Infinity });
    assert.deepEqual(readCalendar({ title: 'x', from: '2026-12-01', until: '2027-01-01', events: [] }), { ...of(), from: at(1), until: at(32) });
  });
});
