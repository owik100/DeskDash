import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Themes } from '../../constants/theme.ts';
import { rateCard, widthOf } from '../rates/rate-card.ts';
import { airBars, airHours, airKeyOf, airLevel, airNotes, airSpread, levelFont, levelSaid, readAir, weatherKeyOf } from './air.ts';

const HOUR = 3600;
const T = 1798120800;
/** As the server sent it for Warsaw on 2026-12-24, shortened. */
const WARSAW = { at: T + 600, zone: 'Europe/Warsaw', index: 31, pm25: 9.5, pm10: 12.2, hours: [31, 36, 41, 62].map((index, i) => ({ at: T + i * HOUR, index })) };
const read = (value: object) => readAir(value as never)!;

describe('readAir', () => {
  it('reads a report, and goes without the parts that are not known', () => {
    const report = read(WARSAW);
    assert.deepEqual([report.at, report.index, report.pm25, report.pm10, report.hours.length], [(T + 600) * 1000, 31, 9.5, 12.2, 4]);
    assert.deepEqual(report.hours[1], { at: (T + HOUR) * 1000, index: 36 });
    const bare = read({ at: T, index: 5, pm25: null, hours: [null, 3, { at: T }, { at: T, index: null }, { at: T, index: 7 }] });
    assert.deepEqual([bare.pm25, bare.pm10, bare.hours], [null, null, [{ at: T * 1000, index: 7 }]]);
  });

  it('is null for anything else, also without an index', () => {
    for (const bad of [undefined, null, 5, 'x', [], {}, { ...WARSAW, index: null }, { ...WARSAW, at: 'now' }]) assert.equal(readAir(bad as never), null);
  });
});

describe('the air', () => {
  it('has the level of the index shown', () => {
    const levels = [0, 20, 20.4, 21, 40, 41, 60, 61, 80, 81, 100, 101, 400].map(n => airLevel(n).text);
    assert.deepEqual(levels, ['Good', 'Good', 'Good', 'Fair', 'Fair', 'Moderate', 'Moderate', 'Poor', 'Poor', 'Very poor', 'Very poor', 'Extremely poor', 'Extremely poor']);
    for (const index of [0, 30, 50, 70, 90, 110]) {
      const { color } = airLevel(index);
      assert.ok(color === 'warning' || color === 'critical' || color in Themes.dark.palette, color);
    }
  });

  it('keeps the hour going on, not those passed', () => {
    const report = read(WARSAW);
    assert.equal(airHours(report, (T + 600) * 1000).length, 4);
    assert.equal(airHours(report, (T + HOUR - 1) * 1000).length, 4);
    assert.deepEqual(airHours(report, (T + 2 * HOUR) * 1000).map(h => h.index), [41, 62]);
    assert.deepEqual(airHours(report, (T + 9 * HOUR) * 1000), []);
  });

  it('says its dust, or how old it is', () => {
    const on = { dust: true, old: false };
    assert.deepEqual(airNotes(read(WARSAW), on), ['PM2.5 9.5 · PM10 12 µg/m³', 'PM2.5 9.5 · PM10 12', 'PM2.5 9.5']);
    assert.deepEqual(airNotes(read({ ...WARSAW, pm25: null }), on), ['PM10 12 µg/m³', 'PM10 12', 'PM10 12']);
    assert.deepEqual(airNotes(read({ ...WARSAW, pm25: null, pm10: null }), on), []);
    assert.deepEqual(airNotes(read(WARSAW), { dust: false, old: false }), []);
    assert.match(airNotes(read(WARSAW), { dust: false, old: true })[0], /^as of \d\d:\d\d$/);
    assert.equal(airSpread(read(WARSAW).hours), 'AQI 31 – 62');
  });

  it('has a bar an hour, inside the chart, low when the air is clean', () => {
    const bars = airBars(read(WARSAW).hours, 70, 40);
    assert.deepEqual(bars.map(b => b.color), ['lime', 'lime', 'warning', 'clay']);
    assert.equal(bars[3].height, 40, 'the highest fills it');
    const day = Array.from({ length: 24 }, (_, i) => ({ at: i, index: i % 2 ? 0 : 12 }));
    for (const width of [60, 70, 190, 700]) for (const bar of airBars(day, width, 40)) {
      assert.ok(bar.x >= 0 && bar.x + bar.width <= width && bar.width >= 1.5, `${width}: ${JSON.stringify(bar)}`);
      assert.ok(bar.height >= 2 && bar.height <= 8 && bar.y + bar.height === 40);
    }
    assert.deepEqual(airBars([], 70, 40), []);
  });

  it('fits its level on every usual card, on the narrowest in its short form', () => {
    for (const index of [10, 30, 50, 70, 90, 110]) for (const [width, height] of [[70, 63], [70, 75], [65, 54], [65, 132], [164, 63], [155, 54], [353, 63], [152, 138], [341, 162]]) {
      const said = levelSaid(airLevel(index), width);
      const card = rateCard({ width, height }, { pair: 'New York', rate: String(index), change: `● ${said}`, notes: [] }, true);
      assert.notEqual(card.change, 'none', `${said} ${width} x ${height}`);
      const font = levelFont(said, card.width, card.text);
      assert.ok(widthOf(`● ${said}`, font) <= card.width && font <= card.text, `${said} ${width} x ${height}`);
    }
  });

  it('is under the key of the same place as the weather', () => {
    assert.equal(airKeyOf('weather.n50-06_e19-94.report'), 'air.n50-06_e19-94.report');
    assert.equal(weatherKeyOf('air.n50-06_e19-94.report'), 'weather.n50-06_e19-94.report');
  });
});
