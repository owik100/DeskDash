import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planned, readCalendar } from '../calendars/agenda.ts';
import { isCalendarKey } from '../protocol/widget-kinds.ts';
import { DEMO_CALENDARS, demoCalendar } from './demo-calendars.ts';

test('every demo calendar has plans for the next weeks on any day of the week, in their order', () => {
  for (let day = 20; day < 27; day++) {
    const now = new Date(2026, 11, day, 23, 30).getTime();
    for (const { key, name } of DEMO_CALENDARS) {
      assert.ok(isCalendarKey(key), key);
      const calendar = readCalendar(demoCalendar(key, now / 1000))!;
      assert.equal(calendar.title, name);
      assert.ok(planned([calendar], now).length >= 8, `${name} on day ${day}`);
      for (let i = 1; i < calendar.events.length; i++) assert.ok(calendar.events[i].start >= calendar.events[i - 1].start);
      assert.ok(calendar.events[0].start < new Date(2026, 11, 8).getTime(), 'the days of the month behind have plans too');
    }
  }
  assert.equal(demoCalendar('calendar.1f0a22b3c4d5.events', 0), undefined);
});

test('a weekend away still goes on on Sunday', () => {
  const sunday = new Date(2026, 11, 27, 12).getTime();
  const events = planned([readCalendar(demoCalendar('calendar.00000000c003.events', sunday / 1000))], sunday);
  assert.equal(events[0].title, 'Weekend away');
  assert.ok(events[0].start < sunday - 24 * 3_600_000);
});
