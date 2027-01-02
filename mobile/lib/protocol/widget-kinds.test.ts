/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import type { Dashboard, DashboardWidget } from './types';
import {
  WidgetKinds,
  findWidgetKind,
  isMadeFor,
  isWidgetColor,
  optionBoolean,
  optionNumber,
  optionNumbers,
  optionIds,
  optionProblem,
  optionString,
  widgetProblems,
} from './widget-kinds.ts';

function widget(kind: string, config?: DashboardWidget['config'], bind: Record<string, string> = {}): DashboardWidget {
  return { id: 'w', kind, bind, config };
}

describe('the descriptions', () => {
  test('kinds and their option and bind names are unique', () => {
    const unique = (names: string[]) => assert.equal(new Set(names).size, names.length, names.join(', '));
    unique(WidgetKinds.map(k => k.kind));
    for (const kind of WidgetKinds) {
      unique(kind.options.map(o => o.name));
      unique(kind.binds.map(b => b.name));
    }
  });

  test('a kind of the device needs no data, every other kind needs some, but the calendar, a plain month without any, and the touchpad, which shows none', () => {
    for (const kind of WidgetKinds) {
      assert.equal(kind.binds.some(b => b.required), !kind.device && !['calendar', 'touchpad'].includes(kind.kind), kind.kind);
    }
    assert.deepEqual(widgetProblems(widget('calendar')), []);
    assert.deepEqual(widgetProblems(widget('touchpad')), []);
  });

  test('defaults fit their options, and every option without one says what is used instead', () => {
    for (const kind of WidgetKinds) {
      for (const option of kind.options) {
        if (option.default === undefined) {
          assert.ok(option.otherwise, `${kind.kind}.${option.name} needs "otherwise"`);
        } else {
          assert.equal(optionProblem(option, option.type === 'numbers' ? [...option.default] : option.default), undefined, `${kind.kind}.${option.name}`);
        }
      }
    }
  });

  test('sizes fit on both phone profiles (4 × 8 and 8 × 4)', () => {
    for (const kind of WidgetKinds) {
      const { minSize: min, defaultSize: size } = kind;
      assert.ok(min.columns >= 1 && min.rows >= 1, kind.kind);
      assert.ok(size.columns >= min.columns && size.rows >= min.rows, `${kind.kind}: default under the minimum`);
      assert.ok(size.columns <= 4 && size.rows <= 4, `${kind.kind}: default too big for a phone`);
    }
  });

  test('the shipped dashboard has no problems', () => {
    const file = new URL('../../../src/DeskDash.Server/Dashboards/pc-monitoring.json', import.meta.url);
    const dashboard = JSON.parse(readFileSync(file, 'utf8')) as Dashboard;
    const widgets = dashboard.pages.flatMap(p => p.widgets);

    assert.ok(widgets.length > 0);
    for (const w of widgets) {
      assert.ok(findWidgetKind(w.kind), `unknown kind ${w.kind}`);
      assert.deepEqual(widgetProblems(w), [], w.id);
    }
  });
});

describe('reading options', () => {
  test('a value that fits is used', () => {
    const gauge = widget('gauge', { max: 120, unit: '°C', chart: false });

    assert.equal(optionNumber(gauge, 'max'), 120);
    assert.equal(optionString(gauge, 'unit'), '°C');
    assert.equal(optionBoolean(gauge, 'chart'), false);
  });

  test('a missing or unusable value gives the default', () => {
    const gauge = widget('gauge', { max: '120', unit: 'much too long', chart: 1 });

    assert.equal(optionNumber(gauge, 'min'), 0);
    assert.equal(optionNumber(gauge, 'max'), 100);
    // No default: the gauge takes the data's unit from the catalog.
    assert.equal(optionString(gauge, 'unit'), undefined);
    assert.equal(optionBoolean(gauge, 'chart'), true);
    assert.equal(optionNumber(widget('slider', { step: 0 }), 'step'), 1);
  });

  test('no default: undefined, the widget works it out (e.g. from the catalog)', () => {
    assert.equal(optionString(widget('value'), 'unit'), undefined);
    assert.equal(optionNumber(widget('slider'), 'max'), undefined);
  });

  test('options the kind does not have, and unknown kinds, give nothing', () => {
    assert.equal(optionNumber(widget('toggle', { max: 5 }), 'max'), undefined);
    assert.equal(optionString(widget('nope', { unit: 'h' }), 'unit'), undefined);
  });

  test('colors are palette names or #hex', () => {
    for (const ok of ['jade', '#abc', '#2dd4bf', '#2dd4bf80']) assert.ok(isWidgetColor(ok), ok);
    for (const bad of ['green', '#12', 'jade ', 7, null]) assert.ok(!isWidgetColor(bad), String(bad));
  });
});

describe('the speed unit', () => {
  test('gauge, chart and value offer bits or bytes, only for data in bit/s', () => {
    for (const kind of ['gauge', 'chart', 'value']) {
      const rate = findWidgetKind(kind)?.options.find(o => o.name === 'rate');
      assert.ok(rate && rate.type === 'choice', kind);
      assert.equal(rate.forUnit, 'bit/s');
      assert.equal(rate.default, 'bits');
      assert.deepEqual(rate.choices.map(c => c.value), ['bits', 'bytes']);
    }
    assert.equal(optionProblem(findWidgetKind('chart')!.options.find(o => o.name === 'rate')!, 'bytes'), undefined);
    assert.ok(optionProblem(findWidgetKind('chart')!.options.find(o => o.name === 'rate')!, 'kbps'));
  });
});

test('a kind made for certain data takes only it, a * standing for any part of the key', () => {
  const made = (kind: string, key: string) => isMadeFor(findWidgetKind(kind)!, key);
  assert.ok(made('media', 'media.now') && !made('media', 'media.now.x'));
  assert.ok(made('weather', 'weather.n50-06_e19-94.report') && made('weather', 'weather.s33-87_e151-21.report'));
  assert.ok(made('claude', 'claude.limits') && !made('claude', 'claude.5h.used') && !made('gauge', 'claude.limits'));
  assert.ok(made('codex', 'codex.limits') && !made('codex', 'claude.limits') && !made('claude', 'codex.limits'));
  assert.ok(made('opencode', 'opencode.limits') && !made('opencode', 'codex.limits') && !made('opencode', 'opencode.30d.used'));
  assert.ok(!made('weather', 'weather.report') && !made('weather', 'weather..report') && !made('weather', 'media.now'));
  assert.ok(made('rate', 'currency.eur_pln.rate') && made('rate', 'crypto.usd-coin_pln.rate') && !made('rate', 'currency.eur_pln') && !made('weather', 'currency.eur_pln.rate'));
  assert.ok(made('air', 'air.n50-06_e19-94.report') && !made('air', 'weather.n50-06_e19-94.report') && !made('weather', 'air.n50-06_e19-94.report'));
  assert.ok(made('feed', 'feed.1f0a22b3c4d5.items') && !made('feed', 'feed.items') && !made('rate', 'feed.1f0a22b3c4d5.items'));
  assert.ok(made('channel', 'channel.1f0a22b3c4d5.stats') && !made('channel', 'channel.stats') && !made('value', 'channel.1f0a22b3c4d5.stats'));
  assert.ok(made('twitch', 'twitch.1f0a22b3c4d5.stats') && !made('channel', 'twitch.1f0a22b3c4d5.stats') && !made('twitch', 'channel.1f0a22b3c4d5.stats'));
  assert.ok(made('calendar', 'calendar.1f0a22b3c4d5.events') && !made('calendar', 'calendar.events') && !made('feed', 'calendar.1f0a22b3c4d5.events'));
  assert.ok(made('apps', 'apps.list') && !made('apps', 'media.now') && !made('select', 'apps.list'));
  assert.ok(made('shortcuts', 'shortcuts.list') && !made('shortcuts', 'apps.list') && !made('apps', 'shortcuts.list'));
  assert.ok(made('sessions', 'ai.sessions') && !made('sessions', 'claude.limits') && !made('claude', 'ai.sessions') && !made('value', 'ai.sessions'));
  assert.ok(made('obs', 'obs.now') && !made('obs', 'media.now') && !made('value', 'obs.now'));
  assert.ok(!made('value', 'media.now'));
});

describe('the clock kind', () => {
  test('needs no data, and shows the time of the device in 24 hours with the date unless set', () => {
    const clock = widget('clock');
    assert.equal(findWidgetKind('clock')?.device, true);
    assert.deepEqual(widgetProblems(clock), []);
    assert.equal(optionString(clock, 'face'), 'digital');
    assert.equal(optionString(clock, 'format'), '24h');
    assert.equal(optionBoolean(clock, 'seconds'), false);
    assert.equal(optionBoolean(clock, 'date'), true);
    assert.equal(optionString(clock, 'dateFormat'), 'day-month');
    assert.equal(optionString(clock, 'zone'), 'device');
    assert.equal(optionString(widget('clock', { zone: 'Asia/Tokyo' }), 'zone'), 'Asia/Tokyo');
    const zone = findWidgetKind('clock')?.options.find(o => o.name === 'zone');
    assert.ok(zone?.type === 'choice' && zone.choices.some(c => c.label === 'UTC+01:00 · Warsaw'));
    // The city under Data in the editor, the rest under Look, as with other kinds.
    assert.deepEqual(findWidgetKind('clock')?.options.filter(o => o.data).map(o => o.name), ['zone']);
  });
});

describe('the timer kind', () => {
  test('has one to four ready times in minutes', () => {
    assert.deepEqual(optionNumbers(widget('timer'), 'times'), [5, 10, 15, 25]);
    assert.deepEqual(optionNumbers(widget('timer', { times: [3, 0.5] }), 'times'), [3, 0.5]);
    for (const bad of [[], [1, 2, 3, 4, 5], [0], [5000], ['5'], 5]) {
      assert.deepEqual(optionNumbers(widget('timer', { times: bad }), 'times'), [5, 10, 15, 25], JSON.stringify(bad));
      assert.equal(widgetProblems(widget('timer', { times: bad })).length, 1, JSON.stringify(bad));
    }
  });
});

describe('the buttons kind', () => {
  test('sets a number like the slider, with a step of 1 unless set, and fits a 2 × 1 card', () => {
    const buttons = findWidgetKind('buttons')!;
    const slider = findWidgetKind('slider')!;

    assert.equal(buttons.name, 'Buttons');
    assert.deepEqual(buttons.binds, slider.binds, 'the same data and action as the slider');
    assert.deepEqual(buttons.options.map(o => o.name), ['accent', 'step', 'unit']);
    assert.equal(buttons.options.find(o => o.name === 'step')!.default, 1);
    assert.deepEqual(buttons.minSize, { columns: 2, rows: 1 });
    assert.deepEqual(buttons.defaultSize, { columns: 2, rows: 1 });
    assert.equal(optionNumber(widget('buttons'), 'step'), 1);
    assert.equal(optionNumber(widget('buttons', { step: 5 }), 'step'), 5);
  });

  test('needs its action, and a step above 0', () => {
    assert.deepEqual(widgetProblems(widget('buttons', { step: 5 }, { value: 'audio.volume', set: 'audio.setVolume' })), []);
    assert.deepEqual(widgetProblems(widget('buttons', { step: 0 }, { value: 'audio.volume' })), [
      'Sets it: choose the action.',
      'Step: must be greater than 0.',
    ]);
  });
});

describe('widgetProblems', () => {
  test('a complete widget has none', () => {
    const slider = widget('slider', { step: 2 }, { value: 'audio.volume', set: 'audio.setVolume' });

    assert.deepEqual(widgetProblems(slider), []);
  });

  test('lists missing binds, options that do not fit and contradicting ranges', () => {
    const slider = widget('slider', { accent: 'green', step: -1 }, { value: 'audio.volume' });
    const gauge = widget('gauge', { min: 50, max: 10 }, { value: 'cpu.usage' });

    assert.deepEqual(widgetProblems(slider), [
      'Sets it: choose the action.',
      'Accent: must be a palette color or a #hex color.',
      'Step: must be greater than 0.',
    ]);
    assert.deepEqual(widgetProblems(gauge), ['Empty at must be less than full at.']);
    // A slider takes the action's range: an old file's range is kept quietly and not used.
    assert.deepEqual(widgetProblems({ ...slider, config: { min: 50, max: 10 }, bind: { value: 'audio.volume', set: 'audio.setVolume' } }), []);
  });

  test('a choice hides items by id', () => {
    const choice = widget('select', { hide: ['hdmi'] }, { options: 'audio.devices', value: 'audio.device', set: 'audio.setDefaultDevice' });
    assert.deepEqual(widgetProblems(choice), []);
    assert.deepEqual(optionIds(choice, 'hide'), ['hdmi']);
    assert.deepEqual(widgetProblems({ ...choice, config: { hide: 'hdmi' } }), ['Shown in the list: must be a list of ids.']);
    assert.deepEqual(optionIds({ ...choice, config: { hide: [1] } }, 'hide'), [], 'a wrong value hides nothing');
  });

  test('a swap needs exactly two different items', () => {
    const bind = { options: 'audio.devices', value: 'audio.device', set: 'audio.setDefaultDevice' };
    assert.deepEqual(widgetProblems(widget('swap', { pair: ['a', 'b'] }, bind)), []);
    assert.deepEqual(widgetProblems(widget('swap', undefined, bind)), ['The two to swap: tick 2.']);
    assert.deepEqual(widgetProblems(widget('swap', { pair: ['a'] }, bind)), ['The two to swap: must be exactly 2 different items.']);
    assert.deepEqual(widgetProblems(widget('swap', { pair: ['a', 'a'] }, bind)), ['The two to swap: must be exactly 2 different items.']);
  });

  test('an apps widget needs one to twelve different apps', () => {
    const apps = (ids?: string[]) => widgetProblems(widget('apps', ids && { apps: ids }, { value: 'apps.list' }));
    assert.deepEqual(apps(), ['Apps: choose at least one.']);
    assert.deepEqual(apps(['a', 'b']), []);
    assert.deepEqual(optionIds(widget('apps', { apps: ['b', 'a'] }), 'apps'), ['b', 'a']);
    for (const wrong of [[], ['a', 'a'], Array.from({ length: 13 }, (_, i) => String(i))]) assert.deepEqual(apps(wrong), ['Apps: must be 1 to 12 different items.']);
  });

  test('an optional bind may be left out, and unknown options are kept quietly', () => {
    assert.deepEqual(widgetProblems(widget('toggle', { future: 1 }, { value: 'audio.muted' })), []);
  });

  test('a size under the minimum', () => {
    const gauge: DashboardWidget = {
      ...widget('gauge', undefined, { value: 'cpu.usage' }),
      position: { row: 0, column: 0, rowSpan: 1, columnSpan: 2 },
    };

    assert.deepEqual(widgetProblems(gauge), ['Size: at least 1 × 2 cells (columns × rows), now 2 × 1.']);
  });

  test('an unknown kind has none (the phone shows a placeholder)', () => {
    assert.deepEqual(widgetProblems(widget('clock')), []);
  });
});
