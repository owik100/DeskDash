import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { JsonValue } from '../protocol/types';
import { Skies, skyShapes } from './pictures.ts';
import { asOf, comingDays, comingHours, dayRange, dayText, degrees, hourText, readWeather, weatherOf, type WeatherDay } from './report.ts';

const at = (iso: string) => Date.parse(iso) / 1000;
/** 23 December 2026, 14:15 in Warsaw. */
const NOW = Date.parse('2026-12-23T13:15:00Z');

const value = {
  at: at('2026-12-23T13:15:00Z'),
  zone: 'Europe/Warsaw',
  temp: 5.4,
  feels: 2.4,
  humidity: 94,
  wind: 11.5,
  windFrom: 317,
  code: 51,
  day: true,
  hours: Array.from({ length: 24 }, (_, i) => ({ at: at('2026-12-23T13:00:00Z') + i * 3600, temp: 5 - i / 4, code: 3, day: i < 3, chance: 35 })),
  days: ['2026-12-23', '2026-12-24', '2026-12-25'].map((date, i) => ({ date, code: 61, max: 6 - i, min: 3 - i, chance: 52, sunrise: 1, sunset: 2 })),
};

describe('readWeather', () => {
  it('reads what the server sends, times in ms', () => {
    const report = readWeather(value)!;
    assert.equal(report.at, NOW);
    assert.deepEqual([report.zone, report.temp, report.code, report.day], ['Europe/Warsaw', 5.4, 51, true]);
    assert.equal(report.hours.length, 24);
    assert.deepEqual(report.hours[0], { at: Date.parse('2026-12-23T13:00:00Z'), temp: 5, code: 3, day: true, chance: 35 });
    assert.deepEqual(report.days[1], { date: '2026-12-24', code: 61, max: 5, min: 2, chance: 52 });
  });

  it('nothing for no value or another one, and gaps for what is missing', () => {
    const others: (JsonValue | undefined)[] = [undefined, null, 5, 'x', [], {}, { at: 'now' }];
    for (const bad of others) assert.equal(readWeather(bad), null);
    const report = readWeather({ at: 1, temp: null, hours: [null, { temp: 3 }, { at: 5 }], days: [{ date: 'soon' }, { date: '2026-12-23' }] })!;
    assert.deepEqual([report.temp, report.code, report.day, report.zone], [null, null, true, 'UTC']);
    assert.deepEqual(report.hours, [{ at: 5000, temp: null, code: null, day: true, chance: null }]);
    assert.deepEqual(report.days, [{ date: '2026-12-23', code: null, max: null, min: null, chance: null }]);
  });
});

describe('the texts', () => {
  it('every code of the service has a picture and a text that fits a narrow card', () => {
    for (const code of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) {
      const weather = weatherOf(code);
      assert.ok(weather && Skies.includes(weather.sky), String(code));
      assert.ok(weather.text.length <= 14, weather.text);
    }
    assert.equal(weatherOf(null), undefined);
    assert.equal(weatherOf(4), undefined);
  });

  it('only the sun and the moon differ between day and night', () => {
    const differ = Skies.filter(sky => JSON.stringify(skyShapes(sky, true)) !== JSON.stringify(skyShapes(sky, false)));
    assert.deepEqual(differ, ['clear', 'mostly', 'partly', 'showers']);
    for (const sky of Skies) for (const shape of skyShapes(sky, true)) assert.ok(!/NaN|undefined/.test(shape.d), sky);
  });

  it('temperatures are whole, with no minus before zero', () => {
    assert.deepEqual([5.4, 5.5, 0.2, -0.4, -3.6, -12, null].map(degrees), ['5°', '6°', '0°', '0°', '−4°', '−12°', '—']);
  });
});

describe('hours and days', () => {
  const report = readWeather(value)!;

  it('the hours after this one, in the time of the place', () => {
    const hours = comingHours(report, NOW);
    assert.equal(hours.length, 23);
    assert.deepEqual(hours.slice(0, 3).map(h => hourText(h, report.zone)), ['15', '16', '17']);
    assert.equal(hourText(hours[0], 'Asia/Tokyo'), '23');
    assert.equal(hourText(hours[0], 'No/Where'), '—');
    // A report that was not renewed: the hours gone since are left out.
    assert.equal(hourText(comingHours(report, NOW + 3 * 3600_000)[0], report.zone), '18');
  });

  it('from today at the place, also after its midnight', () => {
    const names = (now: number) => comingDays(report, now).map(d => dayText(d, report.zone, now));
    assert.deepEqual(names(NOW), ['Today', 'Thu', 'Fri']);
    assert.deepEqual(names(Date.parse('2026-12-23T22:59:00Z')), ['Today', 'Thu', 'Fri']);
    assert.deepEqual(names(Date.parse('2026-12-23T23:01:00Z')), ['Today', 'Fri']);
  });

  it('a day lies in the range of all the days', () => {
    const day = (min: number | null, max: number | null): WeatherDay => ({ date: '2026-12-23', code: 0, min, max, chance: 0 });
    const days = [day(0, 5), day(5, 10), day(null, 4)];
    assert.deepEqual(days.map(d => dayRange(d, days)), [{ from: 0, to: 0.5 }, { from: 0.5, to: 1 }, undefined]);
    assert.deepEqual(dayRange(day(3, 3), [day(3, 3)]), { from: 0, to: 1 });
  });

  it('an old report says when it is from', () => {
    assert.match(asOf(report), /^as of \d\d:15$/);
  });
});
