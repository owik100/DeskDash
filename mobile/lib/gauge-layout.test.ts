import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { gaugeLayout, MAX_RING } from './gauge-layout.ts';

// Rooms inside the card (cardInner) as the app lays them out on two usual phones (393 × 852 and 412 × 915 points,
// safe areas, top bar), by columns × rows: portrait 4 × 8 cells, landscape 8 × 4.
type Size = '1x2' | '2x2' | '3x2' | '4x2' | '2x3' | '3x3' | '3x4' | '4x4';
const phones: Record<string, Record<Size, readonly [number, number]>> = {
  'small portrait': {
    '1x2': [70, 132], '2x2': [152, 114], '3x2': [246, 114], '4x2': [341, 114],
    '2x3': [152, 202], '3x3': [246, 202], '3x4': [246, 289], '4x4': [341, 289],
  },
  'large portrait': {
    '1x2': [75, 153], '2x2': [162, 135], '3x2': [261, 135], '4x2': [360, 135],
    '2x3': [162, 233], '3x3': [261, 233], '3x4': [261, 331], '4x4': [360, 331],
  },
  'small landscape': {
    '1x2': [65, 114], '2x2': [143, 96], '3x2': [233, 96], '4x2': [323, 96],
    '2x3': [143, 174], '3x3': [233, 174], '3x4': [233, 252], '4x4': [323, 252],
  },
  'large landscape': {
    '1x2': [82, 122], '2x2': [176, 104], '3x2': [283, 104], '4x2': [389, 104],
    '2x3': [176, 186], '3x3': [283, 186], '3x4': [283, 268], '4x4': [389, 268],
  },
};
const layout = (phone: string, size: Size) => gaugeLayout(...phones[phone][size], true);

describe('gaugeLayout', () => {
  test('every gauge from 1 × 2 up keeps its chart', () => {
    for (const phone of Object.keys(phones)) {
      for (const size of Object.keys(phones[phone]) as Size[]) assert.notEqual(layout(phone, size).chart, 'none', `${phone} ${size}`);
      assert.equal(layout(phone, '2x2').chart, 'under', phone);
      assert.equal(layout(phone, '4x2').chart, 'beside', phone);
    }
  });

  test('the min/max line wherever it fits, beside or under: in every cell 3 rows high or more, never in 1 × 2 or 2 × 2', () => {
    for (const phone of Object.keys(phones)) {
      for (const size of ['2x3', '3x3', '3x4', '4x4', '4x2'] as const) assert.equal(layout(phone, size).footer, true, `${phone} ${size}`);
      for (const size of ['1x2', '2x2'] as const) assert.equal(layout(phone, size).footer, false, `${phone} ${size}`);
    }
  });

  test('more room, a bigger ring; a wide but low cell is limited by its height', () => {
    for (const phone of Object.keys(phones)) {
      const ring = (size: Size) => layout(phone, size).ring;
      assert.ok(ring('2x3') > ring('2x2'), phone);
      assert.ok(ring('3x3') > ring('3x2'), phone);
      assert.ok(ring('3x4') >= ring('3x3'), phone);
      assert.ok(ring('4x2') > ring('2x2'), phone);
      if (phone.endsWith('portrait')) assert.ok(ring('2x2') > ring('1x2'), phone);
    }
  });

  test("sizes: the chart under takes the width; beside it takes the rest of the width and, with min/max, the ring's height", () => {
    assert.deepEqual(gaugeLayout(233, 96, true), { ring: 71, chart: 'beside', chartWidth: 150, chartHeight: 71 - 18, footer: true, details: 'none', sideWidth: 0, sideStacked: false });
    assert.deepEqual(gaugeLayout(143, 96, true), { ring: 69, chart: 'under', chartWidth: 143, chartHeight: 24, footer: false, details: 'none', sideWidth: 0, sideStacked: false });
    assert.deepEqual(gaugeLayout(233, 174, true), { ring: 129, chart: 'under', chartWidth: 233, chartHeight: 24, footer: true, details: 'none', sideWidth: 0, sideStacked: false });
    assert.deepEqual(gaugeLayout(341, 114, true), { ring: 114, chart: 'beside', chartWidth: 341 - 114 - 12, chartHeight: 114 - 18, footer: true, details: 'none', sideWidth: 0, sideStacked: false });
  });

  test('extra data where it fits: under the chart beside the ring, else beside the ring, else at the bottom when the ring keeps most of it', () => {
    const extra = (phone: string, size: Size) => gaugeLayout(...phones[phone][size], true, 2);
    for (const phone of Object.keys(phones)) {
      assert.equal(extra(phone, '4x2').details, 'column', phone);
      assert.equal(extra(phone, '1x2').details, 'none', `${phone}: too narrow`);
      for (const size of ['2x3', '3x3', '3x4', '4x4'] as const) {
        assert.notEqual(extra(phone, size).details, 'none', `${phone} ${size}`);
        assert.notEqual(extra(phone, size).chart, 'none', 'the chart stays');
      }
    }
    assert.deepEqual(gaugeLayout(341, 114, true, 1), { ...gaugeLayout(341, 114, true), chartHeight: 114 - 18 - 18, details: 'column' });
    assert.deepEqual(gaugeLayout(152, 202, true, 0), gaugeLayout(152, 202, true), 'nothing changes without extra data');
  });

  test('a 2 × 2 gauge with its chart shows its extra data beside the ring on every phone, the ring as big as without it', () => {
    for (const phone of Object.keys(phones)) {
      const [width, height] = phones[phone]['2x2'];
      for (const chart of [true, false]) {
        const plain = gaugeLayout(width, height, chart);
        const extra = gaugeLayout(width, height, chart, 2);
        assert.notEqual(extra.details, 'none', `${phone} chart ${chart}`);
        if (chart) assert.equal(extra.details, 'side', phone);
        if (extra.details !== 'side') continue; // without the chart a big phone puts it at the bottom: a bigger ring
        if (chart) assert.deepEqual({ ...extra, details: 'none', sideWidth: 0, sideStacked: false }, plain, 'with the chart: ring and chart unchanged');
        else assert.ok(extra.ring >= 0.85 * plain.ring, 'without the chart the ring fills the card; it gives up a little for the column');
        assert.ok(extra.sideWidth >= 44 && extra.sideWidth <= 120, String(extra.sideWidth));
        assert.ok(extra.ring + 10 + extra.sideWidth <= width, 'inside the card');
        assert.equal(extra.sideStacked, true, 'each a label over its value: two of them fit beside the ring');
      }
    }
  });

  test('beside a low ring each extra data takes one line, and none when even that does not fit', () => {
    assert.deepEqual(
      [gaugeLayout(110, 40, false, 2).details, gaugeLayout(110, 40, false, 2).sideStacked],
      ['side', false],
      'two lines of label and value need 60 px with the space between; one line each, 32',
    );
    assert.notEqual(gaugeLayout(110, 24, false, 2).details, 'side', 'not even one line each beside a 24 px ring');
    assert.equal(gaugeLayout(130, 58, false, 2).sideStacked, false, '58 px: just too low for two stacked');
    assert.equal(gaugeLayout(130, 60, false, 2).sideStacked, true, '60 px: two stacked with the space between');
    assert.equal(gaugeLayout(70, 132, true, 2).details, 'none', '1 × 2: no room beside the ring');
    assert.equal(gaugeLayout(341, 114, false, 2).details, 'side', '4 × 2 without the chart: the ring keeps its size');
  });

  test('a big card where the ring reaches its limit either way: the chart beside it, where it gets more room', () => {
    const whole = gaugeLayout(682, 252, true); // 8 × 4, the whole screen sideways
    assert.equal(whole.ring, MAX_RING);
    assert.equal(whole.chart, 'beside');
    assert.equal(whole.chartHeight, MAX_RING - 18);
    assert.equal(gaugeLayout(341, 289, true).chart, 'under', '4 × 4 upright: under gives the bigger ring');
  });

  test('the ring fills the room up to a limit; without the chart option, or without room for it, it is alone', () => {
    assert.equal(gaugeLayout(360, 331, true).ring, MAX_RING);
    assert.deepEqual(gaugeLayout(70, 132, false), { ring: 70, chart: 'none', chartWidth: 0, chartHeight: 0, footer: false, details: 'none', sideWidth: 0, sideStacked: false });
    assert.equal(gaugeLayout(116, 60, true).chart, 'none', 'too low for the chart under, too narrow for one beside');
    assert.equal(gaugeLayout(10, 10, true).ring, 24, 'never below the smallest ring');
  });
});
