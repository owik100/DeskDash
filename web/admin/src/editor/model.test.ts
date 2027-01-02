import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';

import type { CatalogKey, Dashboard, DashboardWidget } from '@protocol/types';
import { coveredPlaces } from '../../../../mobile/lib/covered-bottom.ts';
import { WidgetKinds, findWidgetKind } from '../../../../mobile/lib/protocol/widget-kinds.ts';

import {
  addHeadWidget,
  addPage,
  addWidget,
  autoAccent,
  changeData,
  changeKind,
  changeProfile,
  citiesOf,
  editorProblems,
  firstWeatherDetail,
  headIndexOf,
  headOf,
  headSelection,
  hideTopBar,
  kindChoices,
  movePage,
  moveHeadWidget,
  moveWidgets,
  COVERED_SELECTION,
  showConnectedDot,
  addCovered,
  coverBottom,
  coverFrom,
  coverTo,
  coveredText,
  dropIndex,
  removeCovered,
  newDashboard,
  nextHeadKind,
  LEVEL_OPTIONS,
  optionShown,
  placeAll,
  previewMode,
  removeHeadWidget,
  removePage,
  resetWidget,
  sameJson,
  selectionAfter,
  setDetail,
  setOption,
  setTitle,
  slug,
  uniqueId,
  updateHeadWidget,
  withoutLevels,
  type KeyInfo,
  type NewWidget,
} from './model.ts';

const at = (row: number, column: number, rowSpan = 1, columnSpan = 1) => ({ row, column, rowSpan, columnSpan });

function dashboard(widgets: DashboardWidget[], profile = 'phone-portrait'): Dashboard {
  const landscape = profile === 'phone-landscape';
  return {
    id: 'd',
    name: 'D',
    profile,
    columns: landscape ? 8 : 4,
    rows: landscape ? 4 : 8,
    pages: [{ id: 'p', name: 'P', widgets }],
  };
}

const gauge = (id: string, position?: DashboardWidget['position']): DashboardWidget => ({
  id,
  kind: 'gauge',
  bind: { value: 'cpu.usage' },
  ...(position ? { position } : {}),
});

describe('the Auto color', () => {
  it('is the color the phone uses: the data\'s area, else the style\'s own accent', () => {
    assert.equal(autoAccent('cpu.usage', 'basic'), 'var(--iris)');
    assert.equal(autoAccent('net.down', 'neon'), 'var(--lime)');
    assert.equal(autoAccent('obs.now', 'basic'), 'var(--rose)');
    assert.match(autoAccent('channel.1f0a22b3c4d5.stats', 'basic'), /^#[0-9a-f]{6}$/, 'a color of its own, not of the palette');
    assert.equal(autoAccent('twitch.1f0a22b3c4d5.stats', 'basic'), 'var(--violet)');
    // No area: Basic takes the text ink (white on dark), Neon its blue accent.
    assert.equal(autoAccent('youtube.subs', 'basic'), 'var(--ink)');
    assert.equal(autoAccent('youtube.subs', undefined), 'var(--ink)');
    assert.equal(autoAccent('youtube.subs', 'neon'), 'var(--accent)');
    assert.equal(autoAccent(undefined, 'basic'), 'var(--ink)');
  });
});

describe('which options the panel shows', () => {
  const option = (kind: string, name: string) => findWidgetKind(kind)!.options.find(o => o.name === name)!;
  const speed = { key: 'net.down', type: 'number', description: '', unit: 'bit/s', precision: 0, cost: 'cheap', state: 'available' } as CatalogKey;
  const cpu = { ...speed, key: 'cpu.usage', unit: '%' } as CatalogKey;
  const chart: DashboardWidget = { id: 'w', kind: 'chart', bind: { value: 'net.down' } };

  it('the speed unit only for data in bit/s', () => {
    assert.equal(optionShown(option('chart', 'rate'), chart, speed), true);
    assert.equal(optionShown(option('chart', 'rate'), chart, cpu), false);
    assert.equal(optionShown(option('chart', 'rate'), chart, undefined), false);
  });

  it('no warning levels for a network speed: a fast download is not a problem', () => {
    for (const name of ['warning', 'critical']) {
      assert.equal(optionShown(option('gauge', name), chart, speed), false, name);
      assert.equal(optionShown(option('gauge', name), chart, cpu), true, name);
      assert.equal(optionShown(option('gauge', name), chart, { ...speed, key: 'disk.c.read', unit: 'B/s' } as CatalogKey), false, name);
    }
    const withLevels: DashboardWidget = { ...chart, config: { warning: 1, critical: 2, sound: true } };
    for (const name of ['blink', 'sound', 'soundAfter', 'thresholds']) {
      assert.equal(optionShown(option('chart', name), withLevels, speed), false, name);
    }
  });

  it('no warning levels for the battery (levels warn from a value up, a low battery is the trouble) or a time in seconds', () => {
    const battery = { ...speed, key: 'battery.level', unit: '%' } as CatalogKey;
    const uptime = { ...speed, key: 'system.uptime', unit: 's' } as CatalogKey;
    for (const name of ['warning', 'critical']) {
      assert.equal(optionShown(option('gauge', name), chart, battery), false, name);
      assert.equal(optionShown(option('gauge', name), chart, uptime), false, name);
    }
    const value: DashboardWidget = { id: 'u', kind: 'value', bind: { value: 'system.uptime' } };
    assert.equal(optionShown(option('value', 'chart'), value, uptime), false, 'no chart under a time either');
    assert.equal(optionShown(option('value', 'chart'), value, cpu), true);
  });

  it('no range for data that goes up to its total (disk or memory in use): the phone measures it against the total', () => {
    const used = { key: 'disk.c.used', type: 'number', unit: 'B', maxKey: 'disk.c.total' } as CatalogKey;
    for (const kind of ['gauge', 'chart']) {
      for (const name of ['min', 'max']) {
        assert.equal(optionShown(option(kind, name), chart, used), false, kind + ' ' + name);
        assert.equal(optionShown(option(kind, name), chart, cpu), true, kind + ' ' + name);
      }
    }
  });
});

test('the Data tab of a device widget shows every option it has there, none taken for a warning level', () => {
  const kinds = WidgetKinds.filter(k => k.device);
  assert.ok(kinds.some(k => k.kind === 'pomodoro') && kinds.some(k => k.kind === 'timer'));
  for (const { kind, options } of kinds) {
    const fresh: DashboardWidget = { id: 'w1', kind, bind: {} };
    for (const o of options.filter(o => o.data)) {
      assert.equal(optionShown(o, fresh, undefined), true, `${kind} ${o.name}`);
      assert.equal(LEVEL_OPTIONS.includes(o.name), false, `${kind} ${o.name}`);
    }
  }
});

describe('ids', () => {
  it('makes ids the server accepts from names', () => {
    assert.equal(slug('Mój PC — łazienka!'), 'moj-pc-lazienka');
    assert.equal(slug('***', 'page'), 'page');
    assert.equal(slug('x'.repeat(80)).length, 64);
  });

  it('adds a number when the id is taken', () => {
    assert.equal(uniqueId('cpu', new Set(['cpu', 'cpu-2'])), 'cpu-3');
    assert.equal(uniqueId('cpu', new Set()), 'cpu');
  });

  it('a new dashboard has the grid of its profile, one page, and a clock and the battery in the top bar', () => {
    const d = newDashboard('My desk', 'phone-landscape', new Set(['my-desk']));
    assert.equal(d.id, 'my-desk-2');
    assert.deepEqual([d.columns, d.rows, d.pages.length], [8, 4, 1]);
    assert.deepEqual(d.head, [{ kind: 'clock' }, { kind: 'battery' }]);
  });
});

describe('placing widgets', () => {
  it('gives every widget a position, where the phone shows it', () => {
    const d = placeAll(dashboard([gauge('a', at(0, 2, 2, 2)), { id: 'b', kind: 'value', bind: { value: 'ram.used' } }]));
    assert.deepEqual(
      d.pages[0].widgets.map(w => w.position),
      [at(0, 2, 2, 2), at(0, 0)],
    );
  });

  it('keeps the same dashboard when every widget already has its place', () => {
    const d = dashboard([gauge('a', at(0, 0, 2, 2))]);
    assert.equal(placeAll(d), d);
  });

  it('moves what does not fit to a new page after its own', () => {
    const widgets = Array.from({ length: 5 }, (_, i) => gauge(`g${i}`, at(-1, -1, 4, 4)));
    const d = placeAll(dashboard(widgets));
    assert.deepEqual(
      d.pages.map(p => [p.id, p.name, p.widgets.length]),
      [
        ['p', 'P', 2],
        ['p-2', 'P 2', 2],
        ['p-3', 'P 3', 1],
      ],
    );
  });

  it('turning the phone places the widgets again in reading order', () => {
    const d = dashboard([gauge('b', at(0, 2, 2, 2)), gauge('a', at(0, 0, 2, 2)), gauge('c', at(2, 0, 2, 4))]);
    const sideways = changeProfile(d, 'phone-landscape');
    assert.deepEqual([sideways.columns, sideways.rows], [8, 4]);
    assert.deepEqual(
      sideways.pages[0].widgets.map(w => [w.id, w.position]),
      [
        ['a', at(0, 0, 2, 2)],
        ['b', at(0, 2, 2, 2)],
        ['c', at(0, 4, 2, 4)],
      ],
    );
  });
});

describe('adding widgets', () => {
  it('takes the first free place in the default size, with an id from the title', () => {
    const result = addWidget(dashboard([gauge('cpu', at(0, 0, 2, 2))]), 0, {
      kind: 'gauge',
      title: 'CPU',
      bind: { value: 'cpu.usage' },
    });
    assert.ok(result.ok);
    assert.equal(result.id, 'cpu-2');
    assert.deepEqual(result.dashboard.pages[0].widgets[1].position, at(0, 2, 2, 2));
  });

  it('falls back to the minimum size, then says there is no room', () => {
    const almostFull = dashboard([gauge('big', at(0, 0, 8, 3)), gauge('side', at(0, 3, 6, 1))]);
    const small = addWidget(almostFull, 0, { kind: 'gauge', bind: { value: 'cpu.usage' } });
    assert.ok(small.ok);
    assert.deepEqual(small.dashboard.pages[0].widgets[2].position, at(6, 3, 2, 1));

    const full = addWidget(small.dashboard, 0, { kind: 'slider', bind: {} });
    assert.equal(full.ok, false);
    assert.match(!full.ok ? full.error : '', /No free space on this page for Slider \(at least 2 × 2 cells\)/);
  });

  it('goes where it is dropped, under the pointer, in the biggest size there is room for', () => {
    const d = dashboard([gauge('big', at(0, 0, 2, 4)), gauge('side', at(2, 0, 2, 1))]);
    const drop = (x: number, y: number, kind = 'gauge') => {
      const result = addWidget(d, 0, { kind, bind: { value: 'cpu.usage' } }, { x, y });
      return result.ok ? result.dashboard.pages[0].widgets.at(-1)!.position : result.error;
    };
    assert.deepEqual(drop(3, 6), at(5, 2, 2, 2), 'its middle where it is dropped');
    assert.deepEqual(drop(3.9, 7.9), at(6, 2, 2, 2), 'inside the page');
    assert.deepEqual(drop(1.1, 2.1), at(2, 1, 2, 2), 'beside the others');
    assert.match(String(drop(1, 1)), /^No room there for Gauge \(at least 1 × 2 cells\): drop it on a free place\.$/);
    const narrow = dashboard([gauge('a', at(0, 0, 8, 1)), gauge('b', at(0, 2, 8, 2))]);
    const between = addWidget(narrow, 0, { kind: 'gauge', bind: {} }, { x: 1.5, y: 3 });
    assert.ok(between.ok);
    assert.deepEqual(between.dashboard.pages[0].widgets[2].position, at(2, 1, 2, 1), 'smaller where the usual size does not fit');
    const full = addWidget(dashboard([gauge('a', at(0, 0, 8, 4))]), 0, { kind: 'gauge', bind: {} }, { x: 1, y: 1 });
    assert.match(full.ok ? '' : full.error, /^No free space on this page/);
  });

  it('refuses an eleventh widget on a page', () => {
    const ten = dashboard(Array.from({ length: 10 }, (_, i) => gauge(`g${i}`, at(i % 8, Math.floor(i / 8), 1, 1))));
    const result = addWidget(ten, 0, { kind: 'value', bind: {} });
    assert.equal(result.ok, false);
  });
});

describe('editing', () => {
  it('moves widgets by the grid, and keeps the dashboard when nothing moved', () => {
    const d = dashboard([gauge('a', at(0, 0, 2, 2))]);
    assert.equal(moveWidgets(d, 0, [{ i: 'a', x: 0, y: 0, w: 2, h: 2 }]), d);
    assert.deepEqual(moveWidgets(d, 0, [{ i: 'a', x: 2, y: 4, w: 2, h: 3 }]).pages[0].widgets[0].position, at(4, 2, 3, 2));
  });

  it('options equal to the default are left out of the file', () => {
    const w = gauge('a');
    assert.deepEqual(setOption(w, 'max', 120).config, { max: 120 });
    assert.equal(setOption(setOption(w, 'max', 120), 'max', 100).config, undefined);
    assert.equal(setOption(setOption(w, 'unit', '°C'), 'unit', '').config, undefined);
    assert.equal(setOption(w, 'chart', true).config, undefined);
    assert.deepEqual(setOption(w, 'chart', false).config, { chart: false });
    assert.equal(setTitle({ ...w, title: 'CPU' }, '').title, '');
  });

  it('a reset gives the title, options and extra data of the ready-made widget; kind, data and place stay', () => {
    const w: DashboardWidget = { ...gauge('a', at(0, 0, 2, 2)), title: 'Mine', config: { accent: 'jade', max: 120, warning: 50 } };
    const extra: DashboardWidget = { ...w, bind: { value: 'cpu.usage', detail1: 'ram.used', detail2: 'gpu.0.temp' } };
    const ready = { kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage', detail1: 'cpu.temp' } };
    assert.deepEqual(resetWidget(extra, ready).bind, { value: 'cpu.usage', detail1: 'cpu.temp' });
    assert.deepEqual(resetWidget(extra).bind, { value: 'cpu.usage' }, 'nothing ready-made: no extra data');
    const slider: DashboardWidget = { id: 'v', kind: 'slider', bind: { value: 'audio.volume', set: 'audio.setVolume', detail1: 'audio.muted' } };
    assert.deepEqual(resetWidget(slider, { kind: 'slider', bind: { value: 'audio.volume', set: 'audio.setVolume' } }).bind, { value: 'audio.volume', set: 'audio.setVolume' }, 'the action stays');
    const start = { kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage' }, config: { warning: 80, critical: 95 } };
    assert.deepEqual(resetWidget(w, start), {
      id: 'a',
      kind: 'gauge',
      bind: { value: 'cpu.usage' },
      position: at(0, 0, 2, 2),
      title: 'CPU',
      config: { warning: 80, critical: 95 },
    });
    assert.deepEqual(resetWidget(w), { id: 'a', kind: 'gauge', bind: { value: 'cpu.usage' }, position: at(0, 0, 2, 2) }, 'nothing ready-made: no title');
    const toggle = { kind: 'toggle', title: 'Sound', bind: { value: 'cpu.usage' }, config: { onLabel: 'Muted' } };
    assert.equal(resetWidget(w, toggle).config, undefined, "options this kind does not have are left out");
  });

  it('turning the warning levels off removes them with their blinking and sound, and nothing else', () => {
    const w: DashboardWidget = { ...gauge('a'), config: { accent: 'jade', warning: 80, critical: 95, blink: false, sound: true, soundAfter: 5 } };
    assert.deepEqual(withoutLevels(w).config, { accent: 'jade' });
    assert.equal(withoutLevels({ ...gauge('a'), config: { warning: 80 } }).config, undefined);
  });

  it('pages: added with a free name, moved, removed but never the last one', () => {
    let d = dashboard([]);
    const added = addPage(d);
    assert.ok(added.ok);
    d = added.dashboard;
    assert.deepEqual(d.pages.map(p => p.name), ['P', 'Page 2']);
    assert.deepEqual(movePage(d, 1, 0).pages.map(p => p.name), ['Page 2', 'P']);
    assert.equal(removePage(removePage(d, 0), 0).pages.length, 1);
  });

  it('moves a dragged page into the gap it is dropped in', () => {
    const d = { ...dashboard([]), pages: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id, widgets: [] })) };
    const drop = (from: number, gap: number) => movePage(d, from, dropIndex(from, gap)).pages.map(p => p.id).join('');
    assert.equal(drop(0, 2), 'bacd');
    assert.equal(drop(0, 4), 'bcda');
    assert.equal(drop(3, 0), 'dabc');
    // The gaps on its own sides change nothing.
    assert.equal(drop(1, 1), 'abcd');
    assert.equal(drop(1, 2), 'abcd');
    assert.equal(movePage(d, 0, 4), d);
  });
});

describe('problems', () => {
  it('lists widget problems with the page and the widget', () => {
    const d = dashboard([{ id: 'vol', kind: 'slider', title: 'Volume', bind: { value: 'audio.volume' }, position: at(0, 0, 2, 2) }]);
    assert.deepEqual(editorProblems(d), [{ pageIndex: 0, widgetId: 'vol', text: 'P › Volume: Sets it: choose the action.' }]);
  });

  it("a widget's warning level above its critical one is a problem", () => {
    const d = dashboard([{ ...gauge('cpu', at(0, 0, 2, 2)), title: 'CPU', config: { warning: 95, critical: 80 } }]);
    assert.deepEqual(editorProblems(d), [
      { pageIndex: 0, widgetId: 'cpu', text: 'P › CPU: Warning from must not be above critical from.' },
    ]);
  });
});

describe('changing the kind', () => {
  const info: Record<string, KeyInfo> = {
    'cpu.usage': { type: 'number' },
    'audio.muted': { type: 'bool', setBy: 'audio.setMute' },
    'audio.volume': { type: 'number', setBy: 'audio.setVolume' },
    'audio.device': { type: 'object', setBy: 'audio.setDefaultDevice', choicesKey: 'audio.devices' },
    'audio.devices': { type: 'list' },
    'mic.muted': { type: 'bool', setBy: 'mic.setMute' },
    'mic.device': { type: 'object', setBy: 'mic.setDefaultDevice', choicesKey: 'mic.devices' },
    'mic.devices': { type: 'list' },
    'host.name': { type: 'string' },
    'ram.total': { type: 'number', constant: true },
    'net.down': { type: 'number', unit: 'bit/s' },
    'disk.c.read': { type: 'number', unit: 'B/s' },
    'system.uptime': { type: 'number', unit: 's' },
    'battery.plugged': { type: 'bool' },
  };
  const kinds = (w: DashboardWidget) => kindChoices(w, key => info[key]).map(k => k.kind);

  it('offers no ring for a speed, which has no top to fill up to, but keeps a gauge a widget already is', () => {
    assert.deepEqual(kinds({ id: 'n', kind: 'value', bind: { value: 'net.down' } }), ['chart', 'value']);
    assert.deepEqual(kinds({ id: 'n', kind: 'gauge', bind: { value: 'net.down' } }), ['gauge', 'chart', 'value']);
    assert.deepEqual(kinds({ id: 'd', kind: 'value', bind: { value: 'disk.c.read' } }), ['chart', 'value']);
  });

  it('offers a time (uptime) only as a number: neither a ring nor a chart', () => {
    assert.deepEqual(kinds({ id: 'u', kind: 'value', bind: { value: 'system.uptime' } }), ['value']);
  });

  it('offers Now playing only for media.now, and media.now only as Now playing', () => {
    const withMedia = (key: string) => kindChoices({ id: 'm', kind: 'value', bind: { value: key } }, k => (k === 'media.now' ? { type: 'object' } : info[k])).map(k => k.kind);
    assert.deepEqual(withMedia('media.now'), ['value', 'media'], 'its own kind stays');
    assert.deepEqual(kindChoices({ id: 'm', kind: 'media', bind: { value: 'media.now' } }, () => ({ type: 'object' })).map(k => k.kind), ['media']);
    assert.ok(!withMedia('audio.device').includes('media'), 'another object, e.g. the audio output');
  });

  it('offers a switch only for data that can be set: plugged in or not is only shown', () => {
    assert.deepEqual(kinds({ id: 'p', kind: 'value', bind: { value: 'battery.plugged' } }), ['value']);
  });

  it('offers the kinds that take the same data', () => {
    assert.deepEqual(kinds(gauge('a')), ['gauge', 'chart', 'value']);
    assert.deepEqual(kinds({ id: 't', kind: 'value', bind: { value: 'audio.muted' } }), ['toggle', 'value'], 'the switch first: mute is set');
    assert.deepEqual(kinds({ id: 's', kind: 'value', bind: { value: 'host.name' } }), ['value']);
    // A slider needs an action to set the value: a gauge cannot become one.
    assert.ok(!kinds(gauge('a')).includes('slider'));
  });

  it('offers no ring or chart for data that does not change, but keeps the kind a widget already has', () => {
    assert.deepEqual(kinds({ id: 'r', kind: 'value', bind: { value: 'ram.total' } }), ['value']);
    assert.deepEqual(kinds({ id: 'r', kind: 'gauge', bind: { value: 'ram.total' } }), ['gauge', 'value']);
  });

  it('offers a setting (the volume) as a value or a slider, the slider also from a gauge', () => {
    const slider: DashboardWidget = { id: 'v', kind: 'slider', bind: { value: 'audio.volume', set: 'audio.setVolume' } };
    assert.deepEqual(kinds(slider), ['slider', 'buttons', 'value']);
    assert.deepEqual(kinds({ id: 'v', kind: 'gauge', bind: { value: 'audio.volume' } }), ['slider', 'buttons', 'gauge', 'value']);

    // − and +: the same data, action and step; a 2 × 1 card is enough.
    const stepped = { ...slider, config: { step: 5 }, position: at(0, 0, 2, 2) };
    const buttons = changeKind(dashboard([stepped]), 0, 'v', 'buttons', key => info[key]);
    assert.ok(buttons.ok);
    const changed = buttons.dashboard.pages[0].widgets[0];
    assert.deepEqual([changed.kind, changed.bind, changed.config], ['buttons', { value: 'audio.volume', set: 'audio.setVolume' }, { step: 5 }]);
    assert.deepEqual(kinds(changed), ['slider', 'buttons', 'value']);

    // Back to a slider: the action comes from the catalog.
    const value = changeKind(dashboard([{ ...slider, kind: 'value', bind: { value: 'audio.volume' }, position: at(0, 0, 2, 4) }]), 0, 'v', 'slider', key => info[key]);
    assert.ok(value.ok);
    assert.deepEqual(value.dashboard.pages[0].widgets[0].bind, { value: 'audio.volume', set: 'audio.setVolume' });
    const toggle = changeKind(dashboard([{ id: 'm', kind: 'value', bind: { value: 'audio.muted' }, position: at(0, 0, 1, 2) }]), 0, 'm', 'toggle', key => info[key]);
    assert.ok(toggle.ok);
    assert.deepEqual(toggle.dashboard.pages[0].widgets[0].bind, { value: 'audio.muted', set: 'audio.setMute' }, 'a switch that switches');
  });

  it('offers the audio output as a choice, with its list and action from the catalog', () => {
    const output: DashboardWidget = { id: 'o', kind: 'value', bind: { value: 'audio.device' }, position: at(0, 0, 2, 2) };
    assert.deepEqual(kinds(output), ['select', 'swap', 'value']);
    const choice = changeKind(dashboard([output]), 0, 'o', 'select', key => info[key]);
    assert.ok(choice.ok);
    assert.deepEqual(choice.dashboard.pages[0].widgets[0].bind, { value: 'audio.device', options: 'audio.devices', set: 'audio.setDefaultDevice' });
  });

  it('offers the microphone as a choice or a swap of two, and its mute as a switch, like the output', () => {
    const input: DashboardWidget = { id: 'i', kind: 'value', bind: { value: 'mic.device' }, position: at(0, 0, 2, 2) };
    assert.deepEqual(kinds(input), ['select', 'swap', 'value']);
    const swap = changeKind(dashboard([input]), 0, 'i', 'swap', key => info[key]);
    assert.ok(swap.ok);
    assert.deepEqual(swap.dashboard.pages[0].widgets[0].bind, { value: 'mic.device', options: 'mic.devices', set: 'mic.setDefaultDevice' });
    const mute = changeKind(dashboard([{ id: 'm', kind: 'value', bind: { value: 'mic.muted' }, position: at(0, 0, 1, 2) }]), 0, 'm', 'toggle', key => info[key]);
    assert.ok(mute.ok);
    assert.deepEqual(mute.dashboard.pages[0].widgets[0].bind, { value: 'mic.muted', set: 'mic.setMute' });
  });

  it('changing the data fits the widget to it: kind when needed, range, levels, extra data and title', () => {
    const ready: Record<string, NewWidget> = {
      'cpu.usage': { kind: 'gauge', title: 'CPU', bind: { value: 'cpu.usage', detail1: 'cpu.temp' }, config: { warning: 80, critical: 95 } },
      'gpu.0.usage': { kind: 'gauge', title: 'GPU 0', bind: { value: 'gpu.0.usage', detail1: 'gpu.0.temp' }, config: { warning: 90, critical: 98 } },
      'cpu.temp': { kind: 'gauge', title: 'CPU temp', bind: { value: 'cpu.temp' }, config: { warning: 80, critical: 90 } },
      'ram.total': { kind: 'value', bind: { value: 'ram.total' } },
    };
    const more: Record<string, KeyInfo> = {
      ...info,
      'gpu.0.usage': { type: 'number' },
      'cpu.temp': { type: 'number' },
    };
    const cpu: DashboardWidget = {
      id: 'cpu',
      kind: 'gauge',
      title: 'CPU',
      bind: { value: 'cpu.usage', detail1: 'cpu.temp' },
      config: { accent: 'jade', warning: 80, critical: 95, min: 10, max: 90 },
      position: at(0, 0, 2, 2),
    };
    const change = (w: DashboardWidget, key: string) => {
      const result = changeData(dashboard([w]), 0, w.id, key, k => ready[k], k => more[k]);
      assert.ok(result.ok);
      return result.dashboard.pages[0].widgets[0];
    };

    assert.deepEqual(change(cpu, 'gpu.0.usage'), {
      id: 'cpu',
      kind: 'gauge',
      title: 'GPU 0',
      bind: { value: 'gpu.0.usage', detail1: 'gpu.0.temp' },
      config: { warning: 90, critical: 98, accent: 'jade' },
      position: at(0, 0, 2, 2),
    });
    assert.deepEqual(change({ ...cpu, kind: 'chart' }, 'cpu.temp').kind, 'chart', 'a kind that suits the new data stays');
    assert.deepEqual(change(cpu, 'ram.total'), {
      id: 'cpu',
      kind: 'value',
      bind: { value: 'ram.total' },
      config: { accent: 'jade' },
      position: at(0, 0, 2, 2),
    }, 'no ring for data that does not change; no range, levels or title of the CPU');
    assert.equal(change({ ...cpu, title: 'Mój procesor' }, 'cpu.temp').title, 'Mój procesor', 'an own title stays');
    assert.equal(change({ ...cpu, title: '' }, 'cpu.temp').title, '', 'so does no title');

    // Data a gauge cannot show: the ready-made kind, with its whole bind; without one a value.
    ready['audio.muted'] = { kind: 'toggle', title: 'Sound', bind: { value: 'audio.muted', set: 'audio.setMute' } };
    const muted = change(cpu, 'audio.muted');
    assert.deepEqual([muted.kind, muted.title, muted.bind], ['toggle', 'Sound', { value: 'audio.muted', set: 'audio.setMute' }]);
    const name = change(cpu, 'host.name');
    assert.deepEqual([name.kind, name.title, name.bind], ['value', undefined, { value: 'host.name' }]);
    assert.equal(change({ ...name, title: undefined }, 'cpu.temp').kind, 'value', 'a value shows numbers too: it stays');

    // A setting: a gauge becomes the ready-made slider; a slider of other data does not keep the volume's action.
    ready['audio.volume'] = { kind: 'slider', title: 'Volume', bind: { value: 'audio.volume', set: 'audio.setVolume' } };
    const volume = change(cpu, 'audio.volume');
    assert.deepEqual([volume.kind, volume.bind], ['slider', { value: 'audio.volume', set: 'audio.setVolume' }]);
    const back = change(volume, 'cpu.usage');
    assert.deepEqual([back.kind, back.bind], ['gauge', { value: 'cpu.usage', detail1: 'cpu.temp' }]);
    const shown = change({ ...name, title: undefined }, 'audio.volume');
    assert.deepEqual([shown.kind, shown.bind], ['value', { value: 'audio.volume' }], 'a value of the volume stays a value');
  });

  it('keeps id, title and data, and the options both kinds have that were set', () => {
    const d = dashboard([{ ...gauge('cpu', at(0, 0, 2, 2)), title: 'CPU', config: { accent: 'jade', chart: false } }]);
    const result = changeKind(d, 0, 'cpu', 'chart');
    assert.ok(result.ok);
    const w = result.dashboard.pages[0].widgets[0];
    assert.deepEqual(
      { id: w.id, kind: w.kind, title: w.title, bind: w.bind, position: w.position },
      { id: 'cpu', kind: 'chart', title: 'CPU', bind: { value: 'cpu.usage' }, position: at(0, 0, 2, 2) },
    );
    // Only what was set: the gauge's default range is not written in (a chart of percentages has it by default).
    assert.deepEqual(w.config, { accent: 'jade' });
    const back = changeKind(result.dashboard, 0, 'cpu', 'gauge');
    assert.ok(back.ok);
    assert.deepEqual(back.dashboard.pages[0].widgets[0].config, { accent: 'jade' }, 'and back again: still nothing written in');
    const ranged = dashboard([{ ...gauge('cpu', at(0, 0, 2, 2)), config: { max: 120 } }]);
    const kept = changeKind(ranged, 0, 'cpu', 'chart');
    assert.ok(kept.ok);
    assert.deepEqual(kept.dashboard.pages[0].widgets[0].config, { max: 120 }, 'a range the user set goes along');
  });

  it('grows in place when the new kind needs more room, or moves to a free place', () => {
    const value = (id: string, position: DashboardWidget['position']): DashboardWidget => ({
      id,
      kind: 'value',
      bind: { value: 'cpu.usage' },
      position,
    });
    let result = changeKind(dashboard([value('a', at(0, 3))]), 0, 'a', 'chart');
    assert.ok(result.ok);
    // Too close to the right edge for 2 columns: it moves left to stay on the screen.
    assert.deepEqual(result.dashboard.pages[0].widgets[0].position, at(0, 2, 1, 2));

    result = changeKind(dashboard([value('a', at(0, 0)), value('b', at(0, 1))]), 0, 'a', 'chart');
    assert.ok(result.ok);
    assert.deepEqual(result.dashboard.pages[0].widgets[0].position, at(0, 2, 1, 2));
  });

  it('says when the page has no room for the new kind', () => {
    const full = Array.from({ length: 8 }, (_, row) => ({ ...gauge(`g${row}`, at(row, 0, 1, 4)), kind: 'value' }));
    const result = changeKind(dashboard(full), 0, 'g0', 'gauge');
    assert.equal(result.ok, false);
  });
});

test('mini widgets: add, update, move, remove, and the selection that follows', () => {
  // The connection dot is the first of them, also when the dashboard does not name it.
  const bare = removeHeadWidget(removeHeadWidget(newDashboard('D', 'phone-portrait', new Set()), 1), 1);
  assert.equal('head' in bare, false);
  assert.deepEqual(headOf(bare), [{ kind: 'dot' }]);
  assert.deepEqual(newDashboard('D', 'phone-portrait', new Set()).head, [{ kind: 'clock' }, { kind: 'battery' }]);
  assert.equal(nextHeadKind(bare), 'clock');
  const one = addHeadWidget(bare, 'battery');
  assert.equal(nextHeadKind(one), 'clock');
  assert.deepEqual(moveHeadWidget(addHeadWidget(one, 'clock'), 2, -1).head, [{ kind: 'clock' }, { kind: 'battery' }]);
  assert.deepEqual(moveHeadWidget(one, 0, -1), one);
  assert.deepEqual(moveHeadWidget(one, 1, 1), one);
  assert.ok(sameJson(removeHeadWidget(one, 1), bare));
  assert.deepEqual(updateHeadWidget(one, 1, { kind: 'battery', config: { x: 1 } }).head, [{ kind: 'battery', config: { x: 1 } }]);
  assert.equal(headIndexOf(headSelection(2)), 2);
  assert.equal(headIndexOf('cpu'), undefined);
  assert.equal(headIndexOf(undefined), undefined);
  assert.equal(selectionAfter(one, '@head:1'), '@head:1');
  assert.equal(selectionAfter(one, '@head:2'), undefined);
  assert.equal(selectionAfter(bare, '@head:0'), '@head:0');
  const full = ['a', 'b', 'c', 'd'].reduce((d, kind) => addHeadWidget(d, kind), bare);
  assert.equal(nextHeadKind(full), undefined);
});

test('mini widgets: an undo leaves the dashboard equal to what it was (the key keeps its place)', () => {
  const d = newDashboard('D', 'phone-portrait', new Set());
  assert.ok(sameJson(moveHeadWidget(moveHeadWidget(d, 1, 1), 2, -1), d));
  assert.ok(sameJson(addHeadWidget(removeHeadWidget(d, 2), 'battery'), d));
});

test('the connection dot moves as the others, is hidden while connected and shown again, and stays', () => {
  const d = newDashboard('D', 'phone-portrait', new Set());
  const moved = moveHeadWidget(d, 0, 1);
  assert.deepEqual(moved.head, [{ kind: 'clock' }, { kind: 'dot' }, { kind: 'battery' }]);
  assert.ok(sameJson(moveHeadWidget(moved, 1, -1), d));
  const hidden = showConnectedDot(d, 0, false);
  assert.deepEqual(hidden.head, [{ kind: 'dot', config: { whenConnected: false } }, { kind: 'clock' }, { kind: 'battery' }]);
  assert.ok(sameJson(showConnectedDot(hidden, 0, true), d));
  assert.deepEqual(showConnectedDot(moved, 1, false).head?.[1], { kind: 'dot', config: { whenConnected: false } });
  assert.ok(sameJson(removeHeadWidget(d, 0), d));
  assert.deepEqual(editorProblems(hidden), editorProblems(d));
});

test('selectionAfter keeps a widget that is still on some page', () => {
  const d = newDashboard('D', 'phone-portrait', new Set());
  const withWidget = { ...d, pages: [{ ...d.pages[0], widgets: [{ id: 'cpu' } as DashboardWidget] }] };
  assert.equal(selectionAfter(withWidget, 'cpu'), 'cpu');
  assert.equal(selectionAfter(withWidget, 'gone'), undefined);
  assert.equal(selectionAfter(withWidget, undefined), undefined);
  assert.equal(selectionAfter(withWidget, COVERED_SELECTION), COVERED_SELECTION);
});

describe('the weather as extra data', () => {
  const KRAKOW = 'weather.n50-06_e19-94.report';
  const LONDON = 'weather.n51-51_w0-13.report';
  const gauge: DashboardWidget = { id: 'a', kind: 'gauge', bind: { value: 'cpu.usage' } };

  it('comes with the name of its city, and both go with it, the units with the last one', () => {
    const one = setDetail(gauge, 'detail1', KRAKOW, 'Kraków');
    assert.deepEqual(one, { ...gauge, bind: { value: 'cpu.usage', detail1: KRAKOW }, config: { detail1Place: 'Kraków' } });
    const two = setOption(setDetail(one, 'detail2', LONDON, 'London'), 'degrees', 'f');
    assert.deepEqual(setDetail(two, 'detail1', 'media.now').config, { detail2Place: 'London', degrees: 'f' });
    const none = setDetail(setDetail(two, 'detail1', 'media.now'), 'detail2', undefined);
    assert.deepEqual(none, { ...gauge, bind: { value: 'cpu.usage', detail1: 'media.now' } });
    const second = setDetail(two, 'detail1', 'media.now');
    assert.deepEqual([two, second, none].map(firstWeatherDetail), ['detail1', 'detail2', undefined]);
    assert.deepEqual(resetWidget(two), gauge);
  });

  it('a weather widget keeps its own units', () => {
    const weather: DashboardWidget = { id: 'w', kind: 'weather', bind: { value: KRAKOW }, config: { place: 'Kraków', degrees: 'f' } };
    assert.deepEqual(setDetail(setDetail(weather, 'detail1', LONDON, 'London'), 'detail1', undefined), weather);
  });

  it('stays when the widget turns into another kind, and goes with other main data', () => {
    const config = { detail1Place: 'Kraków', degrees: 'f' };
    const w: DashboardWidget = { ...gauge, bind: { value: 'cpu.usage', detail1: KRAKOW }, config, position: { row: 0, column: 0, rowSpan: 2, columnSpan: 2 } };
    const d = { ...newDashboard('D', 'phone-portrait', new Set()), pages: [{ id: 'p', name: 'P', widgets: [w] }] };
    const turned = changeKind(d, 0, 'a', 'value');
    assert.ok(turned.ok);
    assert.deepEqual([turned.dashboard.pages[0].widgets[0].kind, turned.dashboard.pages[0].widgets[0].config], ['value', config]);
    const other = changeData(d, 0, 'a', 'ram.usage', () => undefined, () => undefined);
    assert.ok(other.ok);
    assert.deepEqual(other.dashboard.pages[0].widgets[0].config, undefined);
    assert.deepEqual(citiesOf(d), [{ name: 'Kraków', key: KRAKOW }]);
    assert.deepEqual(citiesOf(other.dashboard), []);
  });

  it('new weather and new air start with a city the dashboard shows, the first their kind does not have yet', () => {
    const LONDON = 'weather.n51-51_w0-13.report';
    const add = (d: Dashboard, kind: string, config?: Record<string, string>, value?: string) => {
      const result = addWidget(d, 0, { kind, bind: value ? { value } : {}, ...(config ? { config } : {}) });
      assert.ok(result.ok);
      const widget = result.dashboard.pages[0].widgets.find(w => w.id === result.id)!;
      return { dashboard: result.dashboard, id: result.id, shows: [widget.bind.value, widget.config?.place] };
    };
    const empty = add(dashboard([]), 'weather');
    assert.deepEqual(empty.shows, [undefined, undefined], 'no city yet: it is to be chosen');

    const krakow = add(dashboard([]), 'weather', { place: 'Kraków' }, KRAKOW);
    const air = add(krakow.dashboard, 'air');
    assert.deepEqual([air.id, ...air.shows], ['air', 'air.n50-06_e19-94.report', 'Kraków']);
    assert.deepEqual(citiesOf(air.dashboard), [{ name: 'Kraków', key: KRAKOW }], 'the same city once');

    const london = add(air.dashboard, 'weather', { place: 'London' }, LONDON);
    assert.deepEqual(citiesOf(london.dashboard).map(c => c.name), ['Kraków', 'London']);
    const second = add(london.dashboard, 'air');
    assert.deepEqual(second.shows, ['air.n51-51_w0-13.report', 'London']);
    assert.deepEqual(add(second.dashboard, 'air').shows[1], 'Kraków', 'all shown: the first again');

    const onlyAir = add(dashboard([]), 'air', { place: 'London' }, 'air.n51-51_w0-13.report');
    assert.deepEqual(add(onlyAir.dashboard, 'weather').shows, [LONDON, 'London']);
    assert.deepEqual(add(onlyAir.dashboard, 'gauge', undefined, 'cpu.usage').shows, ['cpu.usage', undefined]);
  });
});

test('the top bar is hidden and shown again, and then the dashboard is as it was', () => {
  const d = newDashboard('D', 'phone-portrait', new Set());
  const hidden = hideTopBar(d, true);
  assert.equal(hidden.hideTopBar, true);
  assert.deepEqual(editorProblems(hidden), editorProblems(d));
  assert.ok(sameJson(hideTopBar(hidden, false), d));
});

describe('the covered bottom', () => {
  const d = coverBottom(newDashboard('D', 'phone-portrait', new Set()), 10);
  const placesOf = (dashboard: Dashboard) => coveredPlaces(dashboard).map(p => [p.from, p.to]);

  test('the sides of a place never cross, and what is the default is left out', () => {
    const part = coverTo(coverFrom(d, 0, 30), 0, 70);
    assert.deepEqual([part.coveredBottom, part.coveredFrom, part.coveredTo, part.coveredAlso], [10, 30, 70, undefined]);
    assert.equal(coverFrom(part, 0, 90).coveredFrom, 69);
    assert.equal(coverTo(part, 0, 0).coveredTo, 31);
    assert.equal(JSON.stringify(coverTo(coverFrom(part, 0, 0), 0, 100)), JSON.stringify(d));
    assert.equal(JSON.stringify(coverBottom(d, 0)).includes('covered'), false);
  });

  test('the whole width turns into two feet, each as narrow as one likes', () => {
    const feet = addCovered(d);
    assert.deepEqual(placesOf(feet), [[0, 10], [90, 100]]);
    assert.deepEqual(placesOf(coverFrom(coverTo(feet, 0, 3), 1, 97)), [[0, 3], [97, 100]]);
  });

  test('in short, for the bar', () => {
    assert.equal(coveredText(coverBottom(d, 0)), 'Nothing');
    assert.equal(coveredText(d), '10% high');
    assert.equal(coveredText(coverFrom(d, 0, 30)), '10% high, 30–100%');
    assert.equal(coveredText(addCovered(d)), '10% high, 2 places');
  });

  test('a new place goes to the widest room, up to four of them, and comes out again', () => {
    const middle = coverTo(coverFrom(d, 0, 45), 0, 55);
    const two = addCovered(middle);
    assert.deepEqual(placesOf(two), [[0, 10], [45, 55]]);
    const three = addCovered(two);
    assert.deepEqual(placesOf(three), [[0, 10], [45, 55], [90, 100]]);
    const four = addCovered(three);
    assert.deepEqual(placesOf(four)[1], [22, 32]);
    assert.equal(addCovered(four), four);
    assert.deepEqual(placesOf(removeCovered(two, 1)), [[0, 10]]);
    assert.equal(removeCovered(middle, 0), middle);
  });
});

describe('previewMode', () => {
  it('shows the app while it is built, and while that is being asked, whatever the simple toggle', () => {
    assert.equal(previewMode(undefined, false), 'app');
    assert.equal(previewMode(undefined, true), 'app');
    assert.equal(previewMode(true, false), 'app');
    assert.equal(previewMode(true, true), 'app');
  });

  it('shows the build page when the app is not built, and the simple preview once it is turned on', () => {
    assert.equal(previewMode(false, false), 'build');
    assert.equal(previewMode(false, true), 'simple');
  });
});
