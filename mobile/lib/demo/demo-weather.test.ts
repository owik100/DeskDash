import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';

import { airHours, airKeyOf, airLevel, readAir } from '../air/air.ts';
import { comingDays, comingHours, readWeather, weatherOf } from '../weather/report.ts';
import { DEMO_CITIES, demoAir, demoWeather, findDemoCities } from './demo-weather.ts';

const T = 1_800_000_000;

describe('the demo weather', () => {
  it('is a whole report for every city, at any time of the day', () => {
    for (const city of DEMO_CITIES) {
      for (let t = T; t < T + 86_400; t += 3 * 3600 + 700) {
        const report = readWeather(demoWeather(city.key, t))!;
        assert.equal(report.zone, city.zone);
        assert.ok(t * 1000 - report.at < 15 * 60_000 && report.at <= t * 1000, city.name);
        assert.deepEqual([report.hours.length, report.days.length], [24, 7]);
        assert.equal(comingHours(report, t * 1000).length, 23);
        // The day at the place may have begun an hour off the sun's: no day is missing from the start either way.
        assert.ok(comingDays(report, t * 1000).length >= 6, city.name);
        for (const { code } of [report, ...report.hours, ...report.days]) assert.ok(weatherOf(code), String(code));
        for (const { min, max } of report.days) assert.ok(min! < max!);
      }
    }
  });

  it('has snow only where it is cold', () => {
    const skies = (key: string) =>
      Array.from({ length: 10 }, (_, i) => readWeather(demoWeather(key, T + i * 86_400))!).flatMap(({ hours, days }) => [
        ...hours.map(h => ({ code: h.code, temp: h.temp! })),
        ...days.map(d => ({ code: d.code, temp: d.max! })),
      ]);
    for (const { key, name } of DEMO_CITIES) assert.ok(skies(key).every(s => s.code !== 73 || s.temp <= 1), name);
    assert.ok(skies('weather.n89-00_e10-00.report').some(s => s.code === 73), 'near the pole');
  });

  it('stays the same for 15 minutes, differs between places, and is there for a place that is not listed', () => {
    const [london, , , tokyo] = DEMO_CITIES;
    const start = Math.floor(T / 900) * 900;
    assert.deepEqual(demoWeather(london.key, start), demoWeather(london.key, start + 899));
    assert.notDeepEqual(demoWeather(london.key, start), demoWeather(tokyo.key, start));
    assert.ok(readWeather(demoWeather('weather.n48-86_e2-35.report', T)));
    assert.equal(demoWeather('weather.krakow.report', T), undefined);
    assert.equal(demoWeather('cpu.usage', T), undefined);
  });

  it('finds a city by the start of its name, with or without its accents', () => {
    assert.deepEqual(findDemoCities('lon').map(c => c.country), ['United Kingdom', 'Canada']);
    assert.deepEqual(findDemoCities(' krakow').map(c => c.name), ['Kraków']);
    assert.deepEqual(findDemoCities('KRAKÓ').map(c => c.name), ['Kraków']);
    assert.deepEqual([findDemoCities('l'), findDemoCities('zzz')], [[], []]);
  });
});

test('the demo air is a whole report of every city, at several levels within a day', () => {
  for (const { key, name } of DEMO_CITIES) {
    const air = airKeyOf(key);
    const report = readAir(demoAir(air, T))!;
    assert.deepEqual([report.hours.length, airHours(report, T * 1000).length, report.hours[0].index], [24, 24, report.index], name);
    assert.ok(report.hours.every(h => h.index >= 0 && h.index <= 100), name);
    assert.ok(new Set(report.hours.map(h => airLevel(h.index).text)).size >= 3, name);
    assert.deepEqual(demoAir(air, Math.floor(T / 1800) * 1800 + 1799), demoAir(air, T), 'the same for half an hour');
  }
  assert.ok(readAir(demoAir('air.n48-86_e2-35.report', T)));
  for (const key of ['weather.n51-51_w0-13.report', 'air.krakow.report', 'cpu.usage']) assert.equal(demoAir(key, T), undefined);
  assert.equal(demoWeather('air.n51-51_w0-13.report', T), undefined);
});
