import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PART_GAP, RANGE_GAP, RANGE_WIDTH, READING, SIDE_GAP, TEMP_WIDTH, lineOf, tempLineOf, weatherCard, type ForecastPart, type NowPart } from './weather-card.ts';

const ALL = { hours: 23, days: 7 };
/** Every set of options that changes the layout. */
const SETS = [true, false].flatMap(picture =>
  [0, 1, 2, 4].flatMap(readings => [0, 23].flatMap(hours => [0, 7].map(days => ({ extras: { picture, readings }, forecast: { hours, days } })))),
);

/** What a part takes with its texts as wide as they get. */
function nowTakes(now: NowPart) {
  const temp = now.temp * TEMP_WIDTH + (now.range === 'beside' ? RANGE_GAP + RANGE_WIDTH * now.text : 0);
  const texts = (now.lines + (now.range === 'under' ? 1 : 0)) * lineOf(now.text);
  const down = Math.max(tempLineOf(now.temp), now.range === 'beside' ? 2 * tempLineOf(now.text) : 0) + texts;
  return now.place === 'row'
    ? { width: now.picture === 0 ? temp : now.picture + (now.height < 46 && now.temp * TEMP_WIDTH + now.picture + PART_GAP > now.width ? 4 : PART_GAP) + temp, height: Math.max(now.picture, down) }
    : { width: Math.max(now.picture, temp), height: now.picture + down };
}

function forecastTakes(part: ForecastPart) {
  return part.as === 'columns' ? { width: part.count * part.width, height: part.height } : { width: part.width, height: part.count * part.height };
}

describe('weatherCard', () => {
  it('fits in the card whatever its size and options', () => {
    for (const { extras, forecast } of SETS) for (let width = 64; width <= 760; width += 7) {
      for (let height = 36; height <= 760; height += 7) {
        const card = weatherCard({ width, height }, forecast, extras);
        const { now, readings, hours, days } = card;
        const name = `${width} x ${height}: ${JSON.stringify({ extras, forecast, card })}`;
        const taken = nowTakes(now);
        // A pixel of rounding up of the lines is let through.
        assert.ok(taken.width <= now.width + 1 && taken.height <= now.height + 2, `now ${JSON.stringify(taken)} in ${name}`);
        assert.ok((extras.picture ? now.picture >= 20 : now.picture === 0) && now.temp >= 13, name);

        const grid = readings && { width: readings.columns * readings.width, height: Math.ceil(readings.count / readings.columns) * (readings.height + READING.gap) - READING.gap };
        if (readings) assert.ok(readings.count >= 1 && readings.count <= extras.readings && readings.width >= 60, name);
        if (readings?.at === 'beside') assert.ok(now.width + SIDE_GAP + grid!.width <= width && grid!.height <= now.height, name);
        const over = readings?.at === 'under' ? grid!.height + PART_GAP : 0;

        const under = [hours, days].filter(p => p?.at === 'under').map(p => forecastTakes(p!));
        const h = hours?.at === 'beside' ? Math.max(now.height, forecastTakes(hours).height) : now.height;
        assert.ok(over + h + under.reduce((sum, p) => sum + p.height + PART_GAP, 0) <= height, name);
        const left = Math.max(now.width + (hours?.at === 'beside' ? SIDE_GAP + forecastTakes(hours).width : 0), ...under.map(p => p.width));
        assert.ok(left + (days?.at === 'beside' ? SIDE_GAP + forecastTakes(days).width : 0) <= width, name);
        if (days?.at === 'beside') assert.ok(forecastTakes(days).height <= height, name);
      }
    }
  });

  it('a column or a row holds its texts', () => {
    for (let width = 64; width <= 760; width += 3) {
      for (let height = 36; height <= 760; height += 3) {
        const { hours, days } = weatherCard({ width, height }, ALL);
        for (const [part, temps, label] of [[hours, 1, 1.3], [days, 2, 2.9]] as const) {
          if (!part) continue;
          const name = `${width} x ${height}: ${JSON.stringify(part)}`;
          if (part.as === 'columns') {
            const down = lineOf(part.label) + part.picture + lineOf(part.value) + (temps === 2 ? lineOf(part.label) : 0);
            assert.ok(down <= part.height && Math.max(part.picture, part.value * TEMP_WIDTH) <= part.width, name);
          } else {
            assert.ok(Math.max(part.picture, lineOf(part.value)) <= part.height, name);
            assert.ok(part.label * label + part.picture + part.value * TEMP_WIDTH * temps <= part.width, name);
          }
        }
      }
    }
  });

  it('shows more on a bigger card, the same on both usual phones', () => {
    const shows = (width: number, height: number) => {
      const { now, hours, days } = weatherCard({ width, height }, ALL);
      return [now.lines > 0 && 'texts', now.range !== 'none' && 'range', hours && 'hours', days && 'days'].filter(Boolean).join(' ');
    };
    // The rooms of untitled cards: upright, then on a phone lying down.
    for (const [w, h] of [[70, 63], [70, 75], [65, 54]]) assert.equal(shows(w, h), '', `1 x 1: ${w} x ${h}`);
    for (const [w, h] of [[164, 63], [164, 75], [155, 54], [258, 75]]) assert.equal(shows(w, h), 'texts range', `2 or 3 x 1: ${w} x ${h}`);
    for (const [w, h] of [[353, 63], [353, 75], [334, 54], [692, 54]]) assert.equal(shows(w, h), 'texts range hours', `4 or 8 x 1: ${w} x ${h}`);
    for (const [w, h] of [[70, 150], [70, 174], [65, 132]]) assert.equal(shows(w, h), 'texts range', `1 x 2: ${w} x ${h}`);
    for (const [w, h] of [[152, 138], [152, 162], [143, 120], [246, 162]]) assert.equal(shows(w, h), 'texts range hours', `2 or 3 x 2: ${w} x ${h}`);
    for (const [w, h] of [[341, 138], [341, 162], [322, 120], [341, 237], [341, 261], [322, 198], [152, 237], [152, 261], [341, 360], [680, 120], [680, 276]]) {
      assert.equal(shows(w, h), 'texts range hours days', `bigger: ${w} x ${h}`);
    }
  });

  it('the small readings come on bigger cards, and cost neither the hours nor the days', () => {
    const with4 = (width: number, height: number, forecast = ALL) => weatherCard({ width, height }, forecast, { picture: true, readings: 4 });
    for (const [w, h] of [[70, 63], [164, 75], [152, 162], [353, 75]]) assert.equal(with4(w, h).readings, undefined, `${w} x ${h}`);
    assert.deepEqual([[341, 261], [341, 360], [322, 276], [152, 360]].map(([w, h]) => with4(w, h).readings?.count), [4, 3, 4, 2]);
    // Where the hours are turned off, a small card has room for them.
    assert.equal(with4(152, 162, { hours: 0, days: 0 }).readings?.count, 2);
    assert.equal(with4(353, 75, { hours: 0, days: 0 }).readings?.count, 4);
    for (const { forecast } of SETS) for (let width = 120; width <= 760; width += 7) for (let height = 36; height <= 760; height += 7) {
      const [plain, more] = [weatherCard({ width, height }, forecast), with4(width, height, forecast)];
      const name = `${width} x ${height} ${JSON.stringify(forecast)}`;
      assert.equal(more.hours?.count, plain.hours?.count, name);
      assert.equal(more.days === undefined, plain.days === undefined, name);
    }
  });

  it('leaves out what the report has none of', () => {
    const card = weatherCard({ width: 341, height: 261 }, { hours: 0, days: 0 });
    assert.deepEqual([card.hours, card.days], [undefined, undefined]);
    assert.equal(weatherCard({ width: 341, height: 261 }, { hours: 23, days: 0 }).days, undefined);
    assert.equal(weatherCard({ width: 680, height: 120 }, { hours: 2, days: 7 }).hours, undefined);
  });
});
