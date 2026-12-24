/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { AreaAccents, Palette, Themes } from '../constants/theme.ts';

import {
  detailLabel,
  detailText,
  flagText,
  numberParts,
  numberText,
  widgetRate,
  widgetDetails,
  autoRange,
  chartAutoRange,
  dataRange,
  BLINK_HALF_PERIOD_MS,
  formatNumber,
  setupNote,
  sliderValue,
  stepValue,
  buttonsLayout,
  statusLook,
  themeColor,
  thresholdGuides,
  throttle,
  toOption,
  toOptions,
  levelOf,
  serverStatus,
  widgetBlinks,
  widgetLevels,
  widgetName,
  widgetRef,
  widgetSoundDelay,
  widgetTitle,
} from './widget-logic.ts';
import type { CatalogKey, DashboardWidget } from './protocol/types';

describe('extra data on a widget', () => {
  test('detail1 then detail2, the ones that are set', () => {
    const w = (bind: Record<string, string>): DashboardWidget => ({ id: 'a', kind: 'gauge', bind: { value: 'cpu.usage', ...bind } });
    assert.deepEqual(widgetDetails(w({})), []);
    assert.deepEqual(widgetDetails(w({ detail2: 'ram.used', detail1: 'cpu.temp' })), ['cpu.temp', 'ram.used']);
    assert.deepEqual(widgetDetails(w({ detail2: 'ram.used' })), ['ram.used']);
  });

  test('the label leaves out what the key shares with the main one', () => {
    assert.equal(detailLabel('cpu.usage', 'cpu.temp'), 'TEMP');
    assert.equal(detailLabel('gpu.0.usage', 'gpu.0.temp'), 'TEMP');
    assert.equal(detailLabel('cpu.usage', 'gpu.0.temp'), 'GPU 0 TEMP');
    assert.equal(detailLabel('ram.usage', 'ram.used'), 'USED');
    assert.equal(detailLabel(undefined, 'cpu.temp'), 'CPU TEMP');
    assert.equal(detailLabel('cpu.temp', 'cpu.temp'), 'TEMP', 'never empty');
  });

  test('bytes are shown as KB…TB, other numbers with their own unit', () => {
    assert.deepEqual(numberParts(13_314_398_617, 'B'), { text: '12.4', unit: 'GB' });
    assert.deepEqual(numberParts(34_359_738_368, 'B'), { text: '32.0', unit: 'GB' });
    assert.deepEqual(numberParts(1536, 'B'), { text: '1.5', unit: 'KB' });
    assert.deepEqual(numberParts(54.27, '%', 0), { text: '54', unit: '%' });
    assert.equal(numberText(13_314_398_617, 'B'), '12.4 GB');
    assert.equal(numberText(54.27, '°C', 0), '54°C');
    assert.equal(numberText(7, ''), '7');
  });

  test('the value as short text with its unit', () => {
    assert.equal(detailText({ v: 54.27 }, { unit: '°C', precision: 0 }), '54°C');
    assert.equal(detailText({ v: 1200 }, { unit: 'rpm' }), '1200 rpm');
    assert.equal(detailText({ v: 13_314_398_617 }, { unit: 'B' }), '12.4 GB');
    assert.equal(detailText({ v: 512 }, { unit: 'B' }), '512 B');
    assert.equal(detailText({ v: 16_000 }, { unit: 'bit/s', precision: 0 }, 'bytes'), '2.0 KB/s');
    assert.equal(detailText({ v: 16_000 }, { unit: 'bit/s', precision: 0 }), '16.0 Kb/s');
    assert.equal(detailText({ v: 'Speakers' }, undefined), 'Speakers');
    assert.equal(detailText({ v: true }, undefined), 'On');
    assert.equal(detailText({ v: { id: '{0.0.0}', name: 'Speakers (Realtek)' } }, undefined), 'Speakers (Realtek)');
    assert.equal(detailText({ v: [1, 2] }, undefined), '—');
    assert.equal(detailText(undefined, { unit: '°C' }), '—');
    assert.equal(detailText({ v: null }, undefined), '—');
  });
});

describe('formatNumber', () => {
  test('always as many decimals as the precision, so the width does not jump', () => {
    assert.equal(formatNumber(54.27, 1), '54.3');
    assert.equal(formatNumber(54.04, 1), '54.0');
    assert.equal(formatNumber(54, 1), '54.0');
    assert.equal(formatNumber(54.6, 0), '55');
    assert.equal(formatNumber(1.23456, 5), '1.23', 'at most 2');
  });

  test('without a precision: up to one decimal, none for whole numbers', () => {
    assert.equal(formatNumber(54), '54');
    assert.equal(formatNumber(3.14159), '3.1');
    assert.equal(formatNumber(54.04), '54');
  });
});

describe('options', () => {
  test('{ id, name } from the server, { value, label }, and plain values', () => {
    assert.deepEqual(toOption({ id: 'dev-1', name: 'Speakers' }), { id: 'dev-1', label: 'Speakers' });
    assert.deepEqual(toOption({ value: 2, label: 'Two' }), { id: '2', label: 'Two' });
    assert.deepEqual(toOption({ id: 'only-id' }), { id: 'only-id', label: 'only-id' });
    assert.deepEqual(toOption('HDMI'), { id: 'HDMI', label: 'HDMI' });
  });

  test('anything else is not an option and is left out of a list', () => {
    assert.equal(toOption(null), null);
    assert.equal(toOption({ name: 'no id' }), null);
    assert.equal(toOption([1]), null);
    assert.deepEqual(toOptions([{ id: 'a', name: 'A' }, null, true, 'b']), [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'b' },
    ]);
    assert.deepEqual(toOptions({ id: 'a' }), []);
    assert.deepEqual(toOptions(undefined), []);
  });
});

describe('stepValue', () => {
  test('a tap moves the value by the step, up or down', () => {
    assert.equal(stepValue(40, 1, 1, 0, 100), 41);
    assert.equal(stepValue(40, -1, 1, 0, 100), 39);
    assert.equal(stepValue(37, 1, 5, 0, 100), 42, 'by the step from where it is, not to the next multiple');
  });

  test('stays within the range', () => {
    assert.equal(stepValue(98, 1, 5, 0, 100), 100);
    assert.equal(stepValue(100, 1, 1, 0, 100), 100);
    assert.equal(stepValue(2, -1, 5, 0, 100), 0);
    assert.equal(stepValue(150, -1, 1, 0, 100), 100, 'a value from outside the range comes back to its end');
  });

  test('without float noise', () => {
    assert.equal(stepValue(0.1, 1, 0.2, 0, 1), 0.3);
  });
});

describe('buttonsLayout', () => {
  // The space the − and + buttons leave between them for the number, with the gaps (6 px each side).
  const middle = (width: number, button: number) => width - 2 * button - 12;
  // Tabular digits are about 0.6 of the font size wide.
  const fits = (width: number, l: { button: number; numberSize: number }, text: string) =>
    text.length * 0.6 * l.numberSize <= middle(width, l.button);

  test('the number fits between the buttons on the usual cards, "100%" too', () => {
    for (const [width, height] of [
      [152, 30], // 2 × 1 with a title
      [152, 54], // 2 × 1 without one
      [152, 88], // 2 × 2
      [320, 54], // 4 × 1
      [160, 50], // 2 × 1 lying (landscape)
    ]) {
      const layout = buttonsLayout(width, height, '100%');
      assert.ok(fits(width, layout, '100%'), `${width} × ${height}: ${JSON.stringify(layout)}`);
      assert.ok(layout.button <= height, 'the buttons are not cut off at the bottom');
      assert.ok(layout.numberSize >= 12, 'still readable');
    }
  });

  test('buttons as big as the card allows, up to 56 px, and the number at most 40', () => {
    const big = buttonsLayout(320, 200, '42%');
    assert.equal(big.button, 56);
    assert.equal(big.numberSize, 40);
  });

  test('a card squeezed to 1 × 1 still has both buttons inside it', () => {
    const tiny = buttonsLayout(69, 40, '42%');
    assert.ok(2 * tiny.button + 12 <= 69);
  });
});

describe('sliderValue', () => {
  test('maps the position to the range, on steps', () => {
    assert.equal(sliderValue(0.5, 0, 100, 1), 50);
    assert.equal(sliderValue(0.33, 0, 100, 5), 35);
    assert.equal(sliderValue(0.31, 0, 100, 5), 30);
    assert.equal(sliderValue(0.5, 10, 20, 0.1), 15);
  });

  test('stays inside the range, also past the ends of the track', () => {
    assert.equal(sliderValue(-0.2, 0, 100, 1), 0);
    assert.equal(sliderValue(1.4, 0, 100, 1), 100);
    assert.equal(sliderValue(0.99, 0, 100, 30), 90); // the nearest step
    assert.equal(sliderValue(1, 0, 100, 30), 100); // the end is the maximum, though not a step
  });
});

describe('autoRange', () => {
  test('room above and below the readings', () => {
    assert.deepEqual(autoRange([40, 60]), { min: 37, max: 63 });
  });

  test('a flat line gets a minimal span, so small changes do not look huge', () => {
    assert.deepEqual(autoRange([50, 50]), { min: 47.4, max: 52.6 });
  });

  test('no readings: 0-100', () => {
    assert.deepEqual(autoRange([]), { min: 0, max: 100 });
  });
});

describe('throttle', () => {
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  test('the first value goes at once, then only the newest one per interval', async () => {
    const sent: number[] = [];
    const send = throttle<number>(v => sent.push(v), 40);

    send(1);
    send(2);
    send(3);
    assert.deepEqual(sent, [1]);

    await wait(60);
    assert.deepEqual(sent, [1, 3]);
  });

  test('flush sends what is waiting at once (the last position when the finger lifts)', () => {
    const sent: number[] = [];
    const send = throttle<number>(v => sent.push(v), 1000);

    send(1);
    send(2);
    send.flush();

    assert.deepEqual(sent, [1, 2]);
    send.flush(); // nothing left
    assert.deepEqual(sent, [1, 2]);
  });

  test('cancel drops what is waiting', async () => {
    const sent: number[] = [];
    const send = throttle<number>(v => sent.push(v), 20);

    send(1);
    send(2);
    send.cancel();
    await wait(40);

    assert.deepEqual(sent, [1]);
  });
});

describe('statusLook', () => {
  const theme = { scheme: 'dark' as const, warning: '#warn', critical: '#crit' };
  const accent = '#accent';

  test('a normal value keeps the accent, with no badge and no frame', () => {
    assert.deepEqual(statusLook({ v: 40 }, accent, theme), { color: accent });
    assert.deepEqual(statusLook(undefined, accent, theme), { color: accent });
  });

  test("warning and critical take the theme's colors; only critical blinks, unless the widget says otherwise", () => {
    assert.deepEqual(statusLook({ v: 85 }, accent, theme, 'warning'), {
      color: '#warn',
      badge: 'warning',
      badgeColor: '#warn',
      alert: { level: 'warning', color: '#warn', blink: false },
    });
    assert.equal(statusLook({ v: 99 }, accent, theme, 'critical').alert?.blink, true);
    assert.deepEqual(statusLook({ v: 99 }, accent, theme, 'critical', false).alert, {
      level: 'critical',
      color: '#crit',
      blink: false,
    });
  });

  test('themeColor: palette names in the theme, #hex as is, anything else falls back', () => {
    const palette = { ...Themes.dark.palette, jade: '#jade' };
    assert.equal(themeColor('jade', { palette }, '#fallback'), '#jade');
    assert.equal(themeColor('#ff00ff', { palette }, '#fallback'), '#ff00ff');
    assert.equal(themeColor('mauve', { palette }, '#fallback'), '#fallback');
    assert.equal(themeColor('jade', Themes.light, '#fallback'), Palette.jade.light);
  });

  test('a stale value says so first and does not blink', () => {
    assert.deepEqual(statusLook({ v: 99, stale: true }, accent, theme, 'critical'), { color: '#crit', badge: 'stale' });
  });

  test('blinking stays under 3 flashes a second', () => {
    assert.ok(1000 / (2 * BLINK_HALF_PERIOD_MS) <= 3);
  });
});

describe('widgetTitle and widgetName', () => {
  test('own title, none when empty or left out', () => {
    assert.equal(widgetTitle(' CPU '), 'CPU');
    assert.equal(widgetTitle(''), undefined);
    assert.equal(widgetTitle('   '), undefined);
    assert.equal(widgetTitle(undefined), undefined);
  });

  test('a name is always there', () => {
    assert.equal(widgetName('CPU', 'cpu.usage'), 'CPU');
    assert.equal(widgetName('', 'cpu.usage'), 'cpu.usage');
    assert.equal(widgetName(undefined, 'cpu.usage'), 'cpu.usage');
  });
});

describe('dataRange', () => {
  test('0–100 for percentages and temperatures, nothing for the rest', () => {
    assert.deepEqual(dataRange({ unit: '%' }), { min: 0, max: 100 });
    assert.deepEqual(dataRange({ unit: '°C' }), { min: 0, max: 100 });
    assert.equal(dataRange({ unit: 'rpm' }), undefined);
    assert.equal(dataRange({ unit: 'B' }), undefined);
    assert.equal(dataRange(undefined), undefined);
  });

  test('up to the value of its upper bound when the catalog names one (ram.used up to ram.total)', () => {
    const used = { unit: 'B', maxKey: 'ram.total' };
    assert.deepEqual(dataRange(used, { v: 34_359_738_368 }), { min: 0, max: 34_359_738_368 });
    assert.equal(dataRange(used, undefined), undefined, 'not until the total is known');
    assert.equal(dataRange(used, { v: 0 }), undefined);
  });
});

describe('chartAutoRange', () => {
  test('around the readings; with warning lines also over the levels, so they are in view', () => {
    const levels = { warning: 80, critical: 95 };
    assert.deepEqual(chartAutoRange([10, 20], levels, false), autoRange([10, 20]));
    const range = chartAutoRange([10, 20], levels, true);
    assert.ok(range.min < 10 && range.max > 95, JSON.stringify(range));
    assert.equal(thresholdGuides(levels, range, { warning: '#w', critical: '#c' }).length, 2, 'both lines inside');
    assert.deepEqual(chartAutoRange([10, 20], undefined, true), autoRange([10, 20]), 'no levels: nothing to stretch to');
    assert.deepEqual(chartAutoRange([], levels, true), { min: 0, max: 100 }, 'no readings yet');
  });
});

describe('thresholdGuides', () => {
  const theme = { warning: '#warn', critical: '#crit' };
  const levels = { warning: 70, critical: 90 };

  test("both levels in the theme's colors when inside the range", () => {
    assert.deepEqual(thresholdGuides(levels, { min: 0, max: 100 }, theme), [
      { value: 70, color: '#warn' },
      { value: 90, color: '#crit' },
    ]);
  });

  test('levels outside the range, a level left out, and no levels give no lines', () => {
    assert.deepEqual(thresholdGuides(levels, { min: 0, max: 80 }, theme), [{ value: 70, color: '#warn' }]);
    assert.deepEqual(thresholdGuides(levels, { min: 10, max: 40 }, theme), []);
    assert.deepEqual(thresholdGuides({ critical: 90 }, { min: 0, max: 100 }, theme), [{ value: 90, color: '#crit' }]);
    assert.deepEqual(thresholdGuides(undefined, { min: 0, max: 100 }, theme), []);
  });
});

describe("a widget's levels and status", () => {
  const gauge = (config?: DashboardWidget['config']): DashboardWidget => ({ id: 'cpu', kind: 'gauge', bind: { value: 'cpu.usage' }, config });

  test('levels and blinking come from the options; none when neither level is set', () => {
    assert.equal(widgetLevels(gauge()), undefined);
    assert.deepEqual(widgetLevels(gauge({ warning: 70 })), { warning: 70, critical: undefined });
    assert.equal(widgetBlinks(gauge()), true);
    assert.equal(widgetBlinks(gauge({ blink: false })), false);
  });

  test('a sound only when it is on and the widget has a critical level; after 15 s unless set', () => {
    assert.equal(widgetSoundDelay(gauge({ critical: 95 })), undefined, 'off by default');
    assert.equal(widgetSoundDelay(gauge({ sound: true, warning: 80 })), undefined, 'no critical level');
    assert.equal(widgetSoundDelay(gauge({ sound: true, critical: 95 })), 15);
    assert.equal(widgetSoundDelay(gauge({ sound: true, critical: 95, soundAfter: 0 })), 0);
    assert.equal(widgetSoundDelay(gauge({ sound: true, critical: 95, soundAfter: -5 })), 15, 'a wrong value gives the default');
  });

  test("the server's status is looked up by dashboard and widget", () => {
    const value = { v: 91, w: { 'pc/cpu': 'warning' as const } };
    assert.equal(widgetRef('pc', 'cpu'), 'pc/cpu');
    assert.equal(serverStatus(value, 'pc', 'cpu'), 'warning');
    assert.equal(serverStatus(value, 'pc', 'ram'), undefined);
    assert.equal(serverStatus(value, undefined, 'cpu'), undefined);
  });

  test("the editor's preview follows the server's rule: higher is worse, one level alone works", () => {
    assert.equal(levelOf({ v: 95 }, { warning: 80, critical: 95 }), 'critical');
    assert.equal(levelOf({ v: 80 }, { warning: 80, critical: 95 }), 'warning');
    assert.equal(levelOf({ v: 79.9 }, { warning: 80, critical: 95 }), undefined);
    assert.equal(levelOf({ v: 92 }, { critical: 90 }), 'critical');
    assert.equal(levelOf({ v: 'hot' }, { warning: 1 }), undefined);
    assert.equal(levelOf({ v: 92 }, undefined), undefined);
  });
});

describe('setupNote', () => {
  const key: CatalogKey = { key: 'cpu.temp', type: 'number', description: 'CPU temperature', cost: 'cheap', state: 'needsSetup', reason: 'Start LHM' };

  test('the reason when the PC cannot give the value', () => {
    assert.equal(setupNote(undefined, key), 'Start LHM');
    assert.equal(setupNote(undefined, { ...key, reason: undefined }), 'Needs setup on the PC');
    assert.equal(setupNote(undefined, { ...key, state: 'unsupported', reason: undefined }), 'Not available on this PC');
  });

  test('nothing when there is a value or the key is available', () => {
    assert.equal(setupNote({ v: 50 }, key), undefined);
    assert.equal(setupNote(undefined, { ...key, state: 'available' }), undefined);
    assert.equal(setupNote(undefined, undefined), undefined);
  });
});

describe('network speeds', () => {
  test('bits per second scale by 1000, with one decimal from Kb/s', () => {
    assert.equal(numberText(950, 'bit/s'), '950 b/s');
    assert.equal(numberText(12_400, 'bit/s'), '12.4 Kb/s');
    assert.equal(numberText(85_300_000, 'bit/s'), '85.3 Mb/s');
    assert.equal(numberText(1_000_000_000, 'bit/s'), '1.0 Gb/s');
    // Just under a unit rounds up into the next one, not to four digits in this one.
    assert.equal(numberText(999_960, 'bit/s'), '1.0 Mb/s');
    assert.equal(numberText(1_048_535, 'B'), '1.0 MB');
    assert.equal(numberText(999.6, 'bit/s'), '1.0 Kb/s');
    assert.deepEqual(numberParts(85_300_000, 'bit/s'), { text: '85.3', unit: 'Mb/s' });
  });

  test('in bytes: an eighth, scaled by 1024 like memory', () => {
    assert.equal(numberText(8_000, 'bit/s', 0, 'bytes'), '1000 B/s');
    assert.equal(numberText(8 * 1024 * 1024 * 10, 'bit/s', 0, 'bytes'), '10.0 MB/s');
    assert.deepEqual(numberParts(8 * 1536, 'bit/s', 0, 'bytes'), { text: '1.5', unit: 'KB/s' });
  });

  test('the rate means nothing for other units', () => {
    assert.equal(numberText(50, '%', 0, 'bytes'), '50%');
    assert.equal(numberText(1536, 'B', 0, 'bytes'), '1.5 KB');
  });

  test('a disk speed in bytes per second, scaled by 1024', () => {
    assert.equal(numberText(512, 'B/s'), '512 B/s');
    assert.equal(numberText(1536, 'B/s'), '1.5 KB/s');
    assert.equal(numberText(250 * 1024 * 1024, 'B/s'), '250.0 MB/s');
    assert.equal(numberText(1_048_535, 'B/s'), '1.0 MB/s');
  });

  test('a time in seconds (unit s) as a duration: days and hours, hours and minutes, or minutes', () => {
    assert.deepEqual(numberParts(((3 * 24 + 4) * 60 + 5) * 60, 's'), { text: '3d 4h', unit: '' });
    assert.equal(numberText((5 * 60 + 12) * 60 + 30, 's'), '5h 12m');
    assert.equal(numberText(42 * 60 + 59, 's'), '42 min');
    assert.equal(numberText(20, 's'), '0 min');
    assert.equal(numberText(24 * 3600, 's'), '1d 0h');
    assert.equal(detailText({ v: 131 * 60 }, { unit: 's', precision: 0 }), '2h 11m');
  });

  test('whether the computer is plugged in reads as words, not On/Off', () => {
    assert.equal(detailLabel('battery.level', 'battery.plugged'), 'POWER');
    assert.equal(detailText({ v: true }, { unit: undefined }, undefined, 'battery.plugged'), 'Plugged in');
    assert.equal(detailText({ v: false }, { unit: undefined }, undefined, 'battery.plugged'), 'On battery');
    assert.equal(detailText({ v: true }, { unit: undefined }, undefined, 'audio.muted'), 'On');
  });

  test('a value widget of on/off data reads with the same words as its detail', () => {
    assert.equal(flagText(true, 'battery.plugged'), 'Plugged in');
    assert.equal(flagText(false, 'battery.plugged'), 'On battery');
    assert.equal(flagText(false, 'audio.muted'), 'Off');
    assert.equal(flagText(true), 'On');
  });

  test('the battery and the system have area colors', () => {
    assert.equal(AreaAccents.find(a => a.match('battery.level'))?.color, 'jade');
    assert.equal(AreaAccents.find(a => a.match('system.uptime'))?.color, 'sky');
    assert.equal(AreaAccents.find(a => a.match('currency.eur_pln.rate'))?.color, 'iris');
    assert.equal(AreaAccents.find(a => a.match('crypto.bitcoin_pln.rate'))?.color, 'clay');
    assert.equal(AreaAccents.find(a => a.match('mic.muted'))?.color, 'sky', 'the microphone in the blue of the audio');
    assert.equal(AreaAccents.find(a => a.match('media.now'))?.color, 'sky', 'what plays too');
  });

  test('disks have the teal area color', () => {
    assert.equal(AreaAccents.find(a => a.match('disk.c.usage'))?.color, 'teal');
  });

  test('the network has an area color of its own, so Auto is the same in the editor and on the phone', () => {
    assert.equal(AreaAccents.find(a => a.match('net.down'))?.color, 'lime');
    assert.equal(AreaAccents.find(a => a.match('net.up'))?.color, 'lime');
  });

  test('a widget shows bits unless it says bytes', () => {
    const widget = (config?: DashboardWidget['config']): DashboardWidget => ({ id: 'w', kind: 'chart', bind: { value: 'net.down' }, config });
    assert.equal(widgetRate(widget({ rate: 'bytes' })), 'bytes');
    assert.equal(widgetRate(widget()), 'bits');
    assert.equal(widgetRate(widget({ rate: 'nonsense' })), 'bits');
  });
});
