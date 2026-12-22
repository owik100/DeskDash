import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { HeadWidget } from './protocol/types.ts';
import {
  ClockZones,
  clockFormatOf,
  clockLayout,
  clockLines,
  clockText,
  dateTexts,
  DateFormats,
  msToNextMinute,
  msToNextSecond,
  zoneCity,
  zonedTime,
} from './clock-text.ts';

const at = (h: number, m: number, s = 0, ms = 0) => new Date(2026, 11, 15, h, m, s, ms);

describe('clockText', () => {
  it('writes 24h as zero-padded HH:mm without a suffix', () => {
    assert.deepEqual(clockText(at(14, 32), '24h'), { time: '14:32', suffix: null });
    assert.deepEqual(clockText(at(9, 5), '24h'), { time: '09:05', suffix: null });
  });

  it('writes 12h as h:mm with AM/PM, with 12 at midnight and noon', () => {
    assert.deepEqual(clockText(at(0, 5), '12h'), { time: '12:05', suffix: 'AM' });
    assert.deepEqual(clockText(at(12, 0), '12h'), { time: '12:00', suffix: 'PM' });
    assert.deepEqual(clockText(at(23, 59), '12h'), { time: '11:59', suffix: 'PM' });
    assert.deepEqual(clockText(at(9, 5), '12h'), { time: '9:05', suffix: 'AM' });
    assert.deepEqual(clockText(at(13, 0), '12h'), { time: '1:00', suffix: 'PM' });
  });
});

describe('clockText with seconds', () => {
  it('adds them zero-padded', () => {
    assert.equal(clockText(at(9, 5, 7), '24h', true).time, '09:05:07');
    assert.deepEqual(clockText(at(21, 5, 0), '12h', true), { time: '9:05:00', suffix: 'PM' });
  });
});

describe('zonedTime', () => {
  const moment = new Date('2026-12-31T23:30:15Z');

  it('is the time and date in the zone, across midnight and the year', () => {
    assert.deepEqual(zonedTime(moment, 'UTC'), { hours: 23, minutes: 30, seconds: 15, year: 2026, day: 31, month: 11, weekday: 4 });
    assert.deepEqual(zonedTime(moment, 'Asia/Kolkata'), { hours: 5, minutes: 0, seconds: 15, year: 2027, day: 1, month: 0, weekday: 5 });
    assert.equal(zonedTime(new Date('2026-12-31T00:00:00Z'), 'UTC')?.hours, 0, 'midnight is 0, not 24');
  });

  it('follows the daylight saving time of the zone', () => {
    assert.equal(zonedTime(new Date('2026-01-15T12:00:00Z'), 'Europe/Warsaw')?.hours, 13);
    assert.equal(zonedTime(new Date('2026-07-15T12:00:00Z'), 'Europe/Warsaw')?.hours, 14);
  });

  it('is the own time of the device without a zone', () => {
    const local = { hours: 14, minutes: 32, seconds: 5, year: 2026, day: 15, month: 11, weekday: 2 };
    assert.deepEqual(zonedTime(at(14, 32, 5), undefined), local);
    assert.deepEqual(zonedTime(at(14, 32, 5), 'device'), local);
  });

  it('is nothing for a zone the device does not know, rather than a wrong time', () => {
    assert.equal(zonedTime(moment, 'Mars/Olympus'), undefined);
  });

  it('knows every zone offered, each with its city', () => {
    for (const { value, city } of ClockZones) {
      assert.ok(zonedTime(moment, value), value);
      assert.equal(zoneCity(value), city);
    }
    assert.equal(new Set(ClockZones.map(z => z.value)).size, ClockZones.length);
    assert.equal(zoneCity('device'), undefined);
  });
});

describe('the zones offered', () => {
  it('are one city for every full hour from UTC-11 to UTC+14, in order, each with its standard offset', () => {
    const offset = (date: Date, zone: string) => {
      const t = zonedTime(date, zone)!;
      return (Date.UTC(t.year, t.month, t.day, t.hours, t.minutes) - date.getTime()) / 3600000;
    };
    const winter = new Date('2026-01-15T12:00:00Z');
    const summer = new Date('2026-07-15T12:00:00Z');
    // Summer time only ever adds: the lower of the two is the standard one, in the south too.
    const hours = ClockZones.map(z => Math.min(offset(winter, z.value), offset(summer, z.value)));
    assert.deepEqual(hours, Array.from({ length: 26 }, (_, i) => i - 11));
    for (const [i, { offset: text, city }] of ClockZones.entries()) {
      assert.equal(text, `UTC${hours[i] < 0 ? '-' : '+'}${String(Math.abs(hours[i])).padStart(2, '0')}:00`, city);
    }
  });
});

describe('dateTexts', () => {
  const time = zonedTime(new Date(2026, 2, 5, 14, 32), undefined)!;

  it('writes the date in every format, then shorter', () => {
    const first = DateFormats.map(f => dateTexts(time, f.value)[0]);
    assert.deepEqual(first, [
      'Thursday, 5 March',
      'Thursday, March 5',
      '05.03.2026',
      'Thu, 05.03.2026',
      '05/03/2026',
      '03/05/2026',
      '2026-03-05',
    ]);
    for (const { value } of DateFormats) {
      const lengths = dateTexts(time, value).map(text => text.length);
      assert.deepEqual(lengths, [...lengths].sort((a, b) => b - a), value);
    }
    assert.equal(dateTexts(time, 'dd.mm.yyyy').at(-1), '05.03');
    assert.equal(dateTexts(time, 'yyyy-mm-dd').at(-1), '03-05');
  });

  it('shows in the editor what the clock writes', () => {
    const example = zonedTime(new Date(2026, 11, 22), undefined)!;
    for (const { value, label } of DateFormats) assert.equal(label.replace(/ \(.*/, ''), dateTexts(example, value)[0]);
  });
});

describe('clockLines', () => {
  const time = zonedTime(at(14, 32), undefined);

  it('gives the date from the longest to the shortest', () => {
    assert.deepEqual(clockLines(time, undefined, 'day-month'), ['Tuesday, 15 December', 'Tue, 15 Dec', '15 Dec']);
  });

  it('always names the city of another zone', () => {
    assert.deepEqual(clockLines(time, 'Tokyo', 'dd.mm.yyyy'), ['Tokyo · 15.12.2026', 'Tokyo · 15.12', 'Tokyo']);
    assert.deepEqual(clockLines(time, 'Tokyo', undefined), ['Tokyo']);
    assert.deepEqual(clockLines(undefined, 'Tokyo', 'day-month'), ['Tokyo']);
  });

  it('is empty without a date and a city', () => {
    assert.deepEqual(clockLines(time, undefined, undefined), []);
  });
});

describe('clockLayout', () => {
  const lines = ['Tuesday, 15 December', 'Tue, 15 Dec', '15 Dec'];
  const day = { format: '24h', seconds: false, lines } as const;

  it('keeps the time and the line inside the card, whatever its size', () => {
    for (const width of [60, 69, 150, 330, 700]) {
      for (const height of [31, 49, 110, 240, 500]) {
        for (const format of ['24h', '12h'] as const) {
          for (const seconds of [false, true]) {
            const look = clockLayout({ width, height }, { format, seconds, lines });
            const used = look.height + (look.line ? look.lineSize * 1.4 : 0);
            assert.ok(used <= height + 1, `${width} × ${height} ${format} ${seconds}: ${used} high`);
            if (look.size > 10) assert.ok(look.size * (seconds ? 4.2 : 2.7) <= width, `${width} × ${height}: too wide`);
          }
        }
      }
    }
  });

  it('writes the date small enough for a narrow, tall card', () => {
    const look = clockLayout({ width: 60, height: 240 }, day);
    assert.equal(look.line, '15 Dec');
    assert.ok(look.line.length * 0.56 * look.lineSize <= 60);
  });

  it('picks the longest date that fits', () => {
    assert.equal(clockLayout({ width: 330, height: 110 }, day).line, 'Tuesday, 15 December');
    assert.equal(clockLayout({ width: 142, height: 90 }, day).line, 'Tue, 15 Dec');
    assert.equal(clockLayout({ width: 60, height: 49 }, day).line, '15 Dec');
  });

  it('leaves the date out when the time would get too small, and gives it the room', () => {
    const low = clockLayout({ width: 150, height: 31 }, day);
    assert.equal(low.line, undefined);
    assert.equal(low.size, clockLayout({ width: 150, height: 31 }, { ...day, lines: [] }).size);
  });
});

describe('clockFormatOf', () => {
  it('is 12h only for "12h", and 24h for anything else', () => {
    assert.equal(clockFormatOf({ format: '12h' }), '12h');
    const others: HeadWidget['config'][] = [undefined, {}, { format: '24h' }, { format: 'x' }, { format: 12 }];
    for (const c of others) {
      assert.equal(clockFormatOf(c), '24h');
    }
  });
});

describe('msToNextMinute', () => {
  it('is the time left to the next minute boundary, 1 to 60000', () => {
    assert.equal(msToNextMinute(at(10, 0, 0)), 60000);
    assert.equal(msToNextMinute(at(10, 0, 59, 500)), 500);
    assert.equal(msToNextMinute(at(10, 0, 59, 999)), 1);
  });
});

describe('msToNextSecond', () => {
  it('is the time left to the next second boundary, 1 to 1000', () => {
    assert.equal(msToNextSecond(at(10, 0, 5)), 1000);
    assert.equal(msToNextSecond(at(10, 0, 5, 999)), 1);
  });
});
