import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CatalogAction, CatalogKey } from '@protocol/types';

import { DEVICE_PRESETS, ONLINE_PRESETS, areaOf, groupExpanded, groupedKeys, presetsFrom, searchGroups, searchPresets, shortCardName, startLevels, startOf, widgetGroup } from './presets.ts';
import { addWidget, kindChoices, newDashboard, optionShown, resetWidget, setOption, appIdsOf, itemIdsOf, setApps, setItems, setCalendars, setChannels, setFeeds, setPlace, optionFor, setRatePair } from './model.ts';
import { findWidgetKind, widgetProblems } from '../../../../mobile/lib/protocol/widget-kinds.ts';

const key = (k: string, type: CatalogKey['type'], extra: Partial<CatalogKey> = {}): CatalogKey => ({
  key: k,
  type,
  description: `About ${k}`,
  cost: 'cheap',
  state: 'available',
  ...extra,
});
const action = (id: string): CatalogAction => ({ id, description: id, state: 'available' });

const catalog = {
  keys: [
    key('cpu.usage', 'number', { unit: '%' }),
    key('cpu.temp', 'number', { unit: '°C', state: 'needsSetup', reason: 'Start LibreHardwareMonitor', steps: ['Start it'] }),
    key('gpu.0.temp', 'number', { unit: '°C' }),
    key('gpu.0.usage', 'number', { unit: '%' }),
    key('gpu.0.name', 'string'),
    key('gpu.0.memory.usage', 'number', { unit: '%' }),
    key('gpu.0.memory.used', 'number', { unit: 'B', maxKey: 'gpu.0.memory.total' }),
    key('gpu.0.memory.total', 'number', { unit: 'B', constant: true }),
    key('audio.volume', 'number', { unit: '%' }),
    key('audio.devices', 'list'),
    key('audio.device', 'object'),
    key('disk.free', 'number', { unit: '%' }),
    key('net.down', 'number', { unit: 'bit/s' }),
    key('net.up', 'number', { unit: 'bit/s' }),
    key('net.adapter', 'string'),
    key('disk.c.usage', 'number', { unit: '%' }),
    key('disk.c.used', 'number', { unit: 'B', maxKey: 'disk.c.total' }),
    key('disk.c.free', 'number', { unit: 'B' }),
    key('disk.c.total', 'number', { unit: 'B', constant: true }),
    key('disk.c.name', 'string'),
    key('disk.c.read', 'number', { unit: 'B/s' }),
    key('disk.c.write', 'number', { unit: 'B/s' }),
    key('disk.c.active', 'number', { unit: '%' }),
    key('battery.level', 'number', { unit: '%' }),
    key('battery.plugged', 'bool'),
    key('battery.remaining', 'number', { unit: 's' }),
    key('system.uptime', 'number', { unit: 's' }),
  ],
  actions: [action('audio.setVolume'), action('audio.setDefaultDevice')],
};

describe('the Device widgets', () => {
  it('need nothing from the PC, and their ids are no data keys', () => {
    for (const p of DEVICE_PRESETS) {
      assert.equal(p.source, 'Device');
      assert.deepEqual(p.widget.bind, {});
      assert.equal(findWidgetKind(p.widget.kind)?.device, true, p.id);
      assert.ok(p.id.startsWith('device.'), p.id);
    }
    assert.ok(presetsFrom(catalog).every(p => p.source === 'PC'));
  });

  it('are found by the search next to those of the PC', () => {
    const all = [...presetsFrom(catalog), ...DEVICE_PRESETS];
    assert.deepEqual(searchPresets(all, 'clock').map(p => p.id), ['device.clock']);
  });

  it('are all added without problems, and each reminder resets to the one it was', () => {
    for (const p of DEVICE_PRESETS) {
      const added = addWidget(newDashboard('Test', 'phone-portrait', new Set()), 0, p.widget);
      assert.ok(added.ok, p.id);
      const widget = added.dashboard.pages[0].widgets.find(w => w.id === added.id)!;
      assert.deepEqual(widgetProblems(widget), [], p.id);
      const changed = setOption(widget, 'accent', '#112233');
      assert.deepEqual(resetWidget(changed, startOf(DEVICE_PRESETS, changed)), widget, p.id);
    }
    assert.equal(widgetGroup({ kind: 'reminder', bind: {} }), 'Reminders');
    assert.equal(areaOf('Reminders'), 'reminders');
  });

  it('a clock is added without problems, keeps its kind, and resets to how it was added', () => {
    const added = addWidget(newDashboard('Test', 'phone-portrait', new Set()), 0, DEVICE_PRESETS[0].widget);
    assert.ok(added.ok);
    const clock = added.dashboard.pages[0].widgets.find(w => w.id === added.id)!;
    assert.deepEqual(widgetProblems(clock), []);
    assert.deepEqual(kindChoices(clock, () => undefined).map(k => k.kind), ['clock']);
    assert.deepEqual(resetWidget(setOption(clock, 'seconds', true)), clock);
  });

  it('a clock offers the date format only while it shows the date', () => {
    const format = findWidgetKind('clock')!.options.find(o => o.name === 'dateFormat')!;
    const clock = { id: 'w', kind: 'clock', bind: {} };
    assert.ok(optionShown(format, clock, undefined));
    assert.ok(!optionShown(format, setOption(clock, 'date', false), undefined));
  });

  it('a clock offers 24 or 12 hours only while it shows digits', () => {
    const format = findWidgetKind('clock')!.options.find(o => o.name === 'format')!;
    const shown = (face?: string) => optionShown(format, setOption({ id: 'w', kind: 'clock', bind: {} }, 'face', face), undefined);
    assert.deepEqual([undefined, 'digital', 'rings', 'numbers', 'bars', 'minimal'].map(shown), [true, true, true, false, false, false]);
  });

  it('no widget of the data of the PC can turn into a clock', () => {
    const cpu = { id: 'w', kind: 'value', bind: { value: 'cpu.usage' } };
    const infoOf = (k: string) => catalog.keys.find(x => x.key === k);
    assert.ok(!kindChoices(cpu, infoOf).some(k => k.kind === 'clock'));
    // Extra data is on both: it makes neither into the other.
    const extra = { detail1: 'cpu.temp' };
    assert.ok(!kindChoices({ ...cpu, bind: { ...cpu.bind, ...extra } }, infoOf).some(k => k.kind === 'clock'));
    assert.deepEqual(kindChoices({ id: 'c', kind: 'clock', bind: extra }, infoOf).map(k => k.kind), ['clock']);
  });

  it('have their own icon on the page', () => {
    assert.equal(widgetGroup({ kind: 'clock', bind: {} }), 'Time');
    assert.equal(areaOf('Time'), 'time');
    assert.equal(widgetGroup({ kind: 'value', bind: { value: 'cpu.usage' } }), 'CPU');
    assert.equal(widgetGroup({ kind: 'unknown', bind: {} }), 'Other');
  });
});

describe('the OBS widget', () => {
  it('is offered when the server knows OBS, and is ready as it is', () => {
    assert.ok(!presetsFrom(catalog).some(p => p.id === 'obs.now'));
    const presets = presetsFrom({ ...catalog, actions: [...catalog.actions, action('obs.setRecord')] });
    const ready = presets.find(p => p.id === 'obs.now')!;
    assert.deepEqual([ready.source, ready.group, areaOf(ready.group), widgetGroup(ready.widget)], ['PC', 'OBS', 'obs', 'OBS']);
    assert.deepEqual(widgetProblems({ id: 'o', ...ready.widget }), []);
    assert.deepEqual(startOf(presets, ready.widget), ready.widget);
    assert.deepEqual(kindChoices({ id: 'o', ...ready.widget }, () => undefined).map(k => k.kind), ['obs']);
  });
});

describe('the apps widget', () => {
  const opens = { ...catalog, actions: [...catalog.actions, action('apps.open')] };
  const ready = presetsFrom(opens).find(p => p.id === 'apps.list')!;

  it('is offered when the PC can open apps, with only the apps to choose', () => {
    assert.ok(!presetsFrom(catalog).some(p => p.id === 'apps.list'));
    assert.equal(ready.source, 'PC');
    assert.equal(ready.group, 'Apps');
    assert.notEqual(areaOf('Apps'), 'other');
    const added = addWidget(newDashboard('Test', 'phone-portrait', new Set()), 0, ready.widget);
    assert.ok(added.ok);
    const widget = added.dashboard.pages[0].widgets.find(w => w.id === added.id)!;
    assert.deepEqual(widgetProblems(widget), ['Apps: choose at least one.']);
    assert.equal(widgetGroup(widget), 'Apps');
    assert.ok(searchPresets(presetsFrom(opens), 'program').some(p => p.id === 'apps.list'));
  });

  it('keeps its apps in their order, each once and up to twelve, also when it is reset', () => {
    const empty = { id: 'a', ...ready.widget };
    const two = setApps(empty, ['b', 'a', 'b']);
    assert.deepEqual(two.config, { apps: ['b', 'a'] });
    assert.deepEqual(appIdsOf(two), ['b', 'a']);
    assert.deepEqual(widgetProblems(two), []);
    assert.deepEqual(resetWidget(setOption(two, 'hold', true), startOf(presetsFrom(opens), two)), two);
    assert.equal(appIdsOf(setApps(two, Array.from({ length: 15 }, (_, i) => String(i)))).length, 12);
    assert.deepEqual(setApps(two, []), empty);
    assert.deepEqual(kindChoices(two, () => undefined).map(k => k.kind), ['apps']);
    assert.deepEqual(findWidgetKind('apps')!.options.filter(o => optionShown(o, two, undefined)).map(o => o.name), ['accent', 'names', 'hold']);
  });
});

describe('the shortcuts widget', () => {
  const presses = { ...catalog, actions: [...catalog.actions, action('shortcuts.press')] };

  it('is offered when the PC can press keys, and keeps its shortcuts when it is reset', () => {
    assert.ok(!presetsFrom(catalog).some(p => p.id === 'shortcuts.list'));
    const presets = presetsFrom(presses);
    const ready = presets.find(p => p.id === 'shortcuts.list')!;
    assert.deepEqual([ready.source, ready.group, areaOf(ready.group), widgetGroup(ready.widget)], ['PC', 'Shortcuts', 'shortcuts', 'Shortcuts']);
    assert.ok(searchPresets(presets, 'paste').some(p => p.id === 'shortcuts.list'));
    assert.ok(searchPresets(presets, 'powerpoint').some(p => p.id === 'shortcuts.list'));
    const empty = { id: 's', ...ready.widget };
    assert.deepEqual(widgetProblems(empty), ['Shortcuts: choose at least one.']);
    const two = setItems(empty, 'shortcuts', ['b', 'a', 'b']);
    assert.deepEqual(itemIdsOf(two, 'shortcuts'), ['b', 'a']);
    assert.deepEqual(appIdsOf(two), []);
    assert.deepEqual(widgetProblems(two), []);
    assert.deepEqual(resetWidget(setOption(two, 'hold', true), startOf(presets, two)), two);
    assert.deepEqual(findWidgetKind('shortcuts')!.options.filter(o => optionShown(o, two, undefined)).map(o => o.name), ['accent', 'names', 'hold']);
  });
});

describe('the touchpad', () => {
  it('is offered when the PC takes keys, with nothing to choose, and turns into no other kind', () => {
    assert.ok(!presetsFrom(catalog).some(p => p.id === 'pc.touchpad'));
    const presets = presetsFrom({ ...catalog, actions: [...catalog.actions, action('shortcuts.press')] });
    const ready = presets.find(p => p.id === 'pc.touchpad')!;
    assert.deepEqual([ready.source, ready.group, areaOf(ready.group), widgetGroup(ready.widget)], ['PC', 'Mouse', 'mouse', 'Mouse']);
    assert.deepEqual(searchPresets(presets, 'touchpad').map(p => p.id), ['pc.touchpad']);
    const widget = { id: 't', ...ready.widget };
    assert.deepEqual(widgetProblems(widget), []);
    assert.deepEqual(kindChoices(widget, () => undefined).map(k => k.kind), ['touchpad']);
    assert.deepEqual(resetWidget(setOption(widget, 'speed', 'fast'), startOf(presets, widget)), widget);
    assert.ok(!kindChoices({ id: 'c', kind: 'value', bind: { value: 'cpu.usage' } }, () => undefined).some(k => k.kind === 'touchpad'));
  });
});

describe('the Online widgets', () => {
  it('are added with at most the city to choose, and are found by the search', () => {
    const all = [...presetsFrom(catalog), ...ONLINE_PRESETS, ...DEVICE_PRESETS];
    for (const p of ONLINE_PRESETS) {
      assert.equal(p.source, 'Online');
      assert.ok(p.id.startsWith('online.'), p.id);
      const added = addWidget(newDashboard('Test', 'phone-portrait', new Set()), 0, p.widget);
      assert.ok(added.ok, p.id);
      const widget = added.dashboard.pages[0].widgets.find(w => w.id === added.id)!;
      assert.deepEqual(widgetProblems(widget), ['weather', 'air'].includes(widget.kind) ? ['City: choose one.'] : widget.kind === 'feed' ? ['Feed: choose one.'] : ['channel', 'twitch'].includes(widget.kind) ? ['Channel: choose one.'] : [], p.id);
      assert.equal(widgetGroup(widget), p.group);
      assert.notEqual(areaOf(p.group), 'other');
    }
    assert.deepEqual(searchPresets(all, 'weather').map(p => p.id), ['online.weather', 'online.air']);
    assert.deepEqual(searchPresets(all, 'air quality').map(p => p.id), ['online.air']);
    assert.deepEqual(searchPresets(all, 'rss').map(p => p.id), ['online.feed']);
    assert.deepEqual(searchPresets(all, 'news').map(p => p.id), ['online.feed']);
    assert.deepEqual(searchPresets(all, 'youtube').map(p => p.id), ['online.channel']);
    assert.deepEqual(searchPresets(all, 'twitch').map(p => p.id), ['online.twitch']);
    assert.deepEqual(searchPresets(all, 'calendar').map(p => p.id), ['online.calendar']);
    assert.deepEqual(searchPresets(all, 'google').map(p => p.id), ['online.channel', 'online.calendar']);
    assert.deepEqual(searchPresets(all, 'currency').map(p => p.id), ['online.currency', 'online.crypto']);
  });

  it('the city chosen gives the weather its data and its name, and a reset keeps both', () => {
    const added = { id: 'w', ...ONLINE_PRESETS[0].widget };
    const krakow = setPlace(added, { name: 'Kraków', key: 'weather.n50-06_e19-94.report' });
    assert.deepEqual(krakow, { id: 'w', kind: 'weather', bind: { value: 'weather.n50-06_e19-94.report' }, config: { place: 'Kraków' } });
    assert.deepEqual(widgetProblems(krakow), []);
    const changed = setOption(setOption(krakow, 'accent', '#112233'), 'degrees', 'f');
    assert.deepEqual(resetWidget(changed, startOf(ONLINE_PRESETS, changed)), krakow);
    assert.deepEqual(resetWidget(setOption(added, 'days', false), startOf(ONLINE_PRESETS, added)), added);
    assert.deepEqual(widgetProblems(setPlace(added, { name: 'x'.repeat(90), key: 'weather.n1-00_e1-00.report' })), []);
  });

  it('the city chosen gives the air the key of the same place, and it is its own kind only', () => {
    const added = { id: 'a', ...ONLINE_PRESETS.find(p => p.id === 'online.air')!.widget };
    const krakow = setPlace(added, { name: 'Kraków', key: 'weather.n50-06_e19-94.report' });
    assert.deepEqual(krakow, { id: 'a', kind: 'air', bind: { value: 'air.n50-06_e19-94.report' }, config: { place: 'Kraków' } });
    assert.deepEqual(widgetProblems(krakow), []);
    assert.equal(widgetGroup(krakow), 'Weather');
    assert.deepEqual(kindChoices(krakow, () => undefined).map(k => k.kind), ['air']);
    assert.deepEqual(resetWidget(setOption(krakow, 'dust', false), startOf(ONLINE_PRESETS, krakow)), krakow);
    assert.deepEqual(findWidgetKind('air')!.options.filter(o => optionShown(o, krakow, undefined)).map(o => o.name), ['dust', 'hours']);
  });

  it('the feed chosen stays when the widget is reset, and it is its own kind only', () => {
    const feed = { id: 'f', ...ONLINE_PRESETS.find(p => p.id === 'online.feed')!.widget, bind: { value: 'feed.1f0a22b3c4d5.items' } };
    assert.deepEqual(widgetProblems(feed), []);
    assert.equal(widgetGroup(feed), 'News');
    assert.deepEqual(kindChoices(feed, () => undefined).map(k => k.kind), ['feed']);
    assert.deepEqual(resetWidget(setOption(feed, 'age', false), startOf(ONLINE_PRESETS, feed)), feed);
  });

  it('the channel chosen stays when the widget is reset, and it is its own kind only', () => {
    const channel = { id: 'c', ...ONLINE_PRESETS.find(p => p.id === 'online.channel')!.widget, bind: { value: 'channel.1f0a22b3c4d5.stats' } };
    assert.deepEqual(widgetProblems(channel), []);
    assert.equal(widgetGroup(channel), 'Channels');
    assert.deepEqual(kindChoices(channel, () => undefined).map(k => k.kind), ['channel']);
    assert.deepEqual(resetWidget(setOption(channel, 'views', false), startOf(ONLINE_PRESETS, channel)), channel);
    const twitch = { id: 't', ...ONLINE_PRESETS.find(p => p.id === 'online.twitch')!.widget, bind: { value: 'twitch.1f0a22b3c4d5.stats' } };
    assert.deepEqual([widgetProblems(twitch), widgetGroup(twitch), kindChoices(twitch, () => undefined).map(k => k.kind)], [[], 'Channels', ['twitch']]);
  });

  it('a channel widget takes up to five channels in their order, and changes by itself only with more than one', () => {
    const keys = Array.from({ length: 6 }, (_, i) => `channel.00000000000${i}.stats`);
    const one = setChannels({ id: 'c', ...ONLINE_PRESETS.find(p => p.id === 'online.channel')!.widget }, keys.slice(0, 1));
    const all = setChannels(one, keys);
    assert.deepEqual(all.bind, { value: keys[0], channel2: keys[1], channel3: keys[2], channel4: keys[3], channel5: keys[4] });
    assert.deepEqual(widgetProblems(all), []);
    assert.deepEqual(resetWidget(setOption(all, 'rotate', '30'), startOf(ONLINE_PRESETS, all)), all);
    assert.deepEqual(setChannels(all, [keys[2]]).bind, { value: keys[2] });
    const shown = (w: typeof one) => findWidgetKind('channel')!.options.filter(o => optionShown(o, w, undefined)).map(o => o.name);
    assert.deepEqual(shown(one), ['accent', 'views', 'videos']);
    assert.deepEqual(shown(all), ['accent', 'rotate', 'views', 'videos']);
    const rotates = findWidgetKind('twitch')!.options.find(o => o.name === 'rotate')!;
    assert.deepEqual([one, all].map(w => optionShown(rotates, { ...w, kind: 'twitch' }, undefined)), [false, true]);
  });

  it('a news widget takes up to five feeds in their order, and changes by itself only with more than one', () => {
    const keys = Array.from({ length: 6 }, (_, i) => `feed.00000000000${i}.items`);
    const one = setFeeds({ id: 'f', ...ONLINE_PRESETS.find(p => p.id === 'online.feed')!.widget }, keys.slice(0, 1));
    assert.deepEqual(one.bind, { value: keys[0] });
    const all = setFeeds(one, keys);
    assert.deepEqual(all.bind, { value: keys[0], feed2: keys[1], feed3: keys[2], feed4: keys[3], feed5: keys[4] });
    assert.deepEqual(widgetProblems(all), []);
    assert.deepEqual(resetWidget(setOption(all, 'rotate', '30'), startOf(ONLINE_PRESETS, all)), all, 'a reset keeps the feeds');
    assert.deepEqual(setFeeds(all, [keys[2], keys[0]]).bind, { value: keys[2], feed2: keys[0] });
    assert.deepEqual(widgetProblems(setFeeds(all, [])), ['Feed: choose one.']);
    const shown = (w: typeof one) => findWidgetKind('feed')!.options.filter(o => optionShown(o, w, undefined)).map(o => o.name);
    assert.deepEqual(shown(one), ['accent', 'opens', 'source', 'age']);
    assert.deepEqual(shown(all), ['accent', 'rotate', 'opens', 'source', 'age']);
  });

  it('a calendar widget takes up to five calendars, keeps them when it is reset, and is its own kind only', () => {
    const keys = Array.from({ length: 6 }, (_, i) => `calendar.00000000000${i}.events`);
    const all = setCalendars({ id: 'c', ...ONLINE_PRESETS.find(p => p.id === 'online.calendar')!.widget }, keys);
    assert.deepEqual(all.bind, { value: keys[0], calendar2: keys[1], calendar3: keys[2], calendar4: keys[3], calendar5: keys[4] });
    assert.deepEqual(widgetProblems(all), []);
    assert.equal(widgetGroup(all), 'Calendar');
    assert.deepEqual(kindChoices(all, () => undefined).map(k => k.kind), ['calendar']);
    assert.deepEqual(resetWidget(setOption(all, 'where', false), startOf(ONLINE_PRESETS, all)), all);
    assert.deepEqual(setCalendars(all, [keys[2]]).bind, { value: keys[2] });
    const shown = (w: typeof all) => findWidgetKind('calendar')!.options.filter(o => optionShown(o, w, undefined)).map(o => o.name);
    assert.deepEqual(shown(all), ['accent', 'look', 'weekStart', 'format', 'where']);
    assert.deepEqual(shown(setOption(all, 'look', 'list')), ['accent', 'look', 'format', 'where']);
    const none = setCalendars(all, []);
    assert.deepEqual([widgetProblems(none), shown(none), widgetGroup(none)], [[], ['accent', 'look', 'weekStart'], 'Calendar'], 'a plain month');
    assert.deepEqual(shown(setOption(all, 'look', 'week')), ['accent', 'look', 'weekStart', 'format', 'where']);
    const look = findWidgetKind('calendar')!.options.find(o => o.name === 'look')!;
    const choices = (w: typeof all) => { const o = optionFor(look, w); return o.type === 'choice' ? [o.default, ...o.choices.map(c => c.value)] : []; };
    assert.deepEqual([choices(all), choices(none)], [['list', 'list', 'month', 'week'], ['month', 'month', 'week']]);
  });

  it('the panel shows every option of the weather but the name, which comes with the city', () => {
    const weather = { id: 'w', ...ONLINE_PRESETS[0].widget };
    const shown = (w: typeof weather) => findWidgetKind('weather')!.options.filter(o => optionShown(o, w, undefined)).map(o => o.name);
    assert.deepEqual(shown(weather), ['accent', 'degrees', 'feels', 'chance', 'wind', 'humidity', 'art', 'motion', 'hours', 'days']);
    assert.ok(!shown({ ...weather, config: { art: false } }).includes('motion'));
  });

  it('the pair of a rate can be changed, and one taken twice changes places', () => {
    const euro = { id: 'r', kind: 'rate', bind: { value: 'currency.eur_usd.rate' }, config: { span: '1y' } };
    const value = (w: { bind: Record<string, string> }) => w.bind.value;
    assert.deepEqual(setRatePair(euro, { quote: 'pln' }), { ...euro, bind: { value: 'currency.eur_pln.rate' } });
    assert.equal(value(setRatePair(euro, { base: 'usd' })), 'currency.usd_eur.rate');
    assert.equal(value(setRatePair(euro, { quote: 'eur' })), 'currency.usd_eur.rate');
    assert.equal(value(setRatePair({ ...euro, bind: { value: 'crypto.bitcoin_usd.rate' } }, { base: 'usd-coin' })), 'crypto.usd-coin_usd.rate');
    assert.deepEqual(setRatePair(euro, { base: 'usd', quote: 'eur' }), { ...euro, bind: { value: 'currency.usd_eur.rate' } }, 'the swap button');
    const cpu = { id: 'c', kind: 'gauge', bind: { value: 'cpu.usage' } };
    assert.equal(setRatePair(cpu, { base: 'usd' }), cpu);
  });

  it('a rate asks what its change is over only with a change and a chart', () => {
    const rate = { id: 'r', kind: 'rate', bind: { value: 'currency.eur_usd.rate' } };
    const shown = (config?: Record<string, boolean>) => findWidgetKind('rate')!.options.filter(o => optionShown(o, { ...rate, config }, undefined)).map(o => o.name);
    assert.deepEqual(shown(), ['accent', 'change', 'chart', 'span', 'changeOver']);
    assert.deepEqual(shown({ change: false }), ['accent', 'change', 'chart', 'span']);
    assert.deepEqual(shown({ chart: false }), ['accent', 'change', 'chart']);
  });

  it('the time a chart shows names its usual one once, and only a coin has 24 hours', () => {
    const labels = (value: string, config?: Record<string, string>) => {
      const w = { id: 'r', kind: 'rate', bind: { value }, config };
      const option = optionFor(findWidgetKind('rate')!.options.find(o => o.name === 'span')!, w);
      return option.type === 'choice' ? option.choices.map(c => c.label) : [];
    };
    assert.deepEqual(labels('currency.eur_usd.rate'), ['7 days', '30 days (usual)', '90 days', '1 year']);
    assert.deepEqual(labels('crypto.bitcoin_usd.rate'), ['24 hours', '7 days (usual)', '30 days', '90 days', '1 year']);
    assert.deepEqual(labels('currency.eur_usd.rate', { span: '30d' }), ['7 days', '30 days (usual)', '30 days', '90 days', '1 year'], 'one set by hand still shows');
  });

  it('a rate is its own kind only, and a reset keeps its pair', () => {
    const rate = { id: 'r', kind: 'rate', bind: { value: 'crypto.ethereum_pln.rate' } };
    assert.deepEqual(kindChoices(rate, () => undefined).map(k => k.kind), ['rate']);
    assert.equal(widgetGroup(rate), 'Rates');
    assert.deepEqual(resetWidget(setOption(rate, 'chart', false), startOf(ONLINE_PRESETS, rate)), rate);
  });

  it('the weather is its own kind only, under its own icon, whatever the city', () => {
    const weather = { id: 'w', kind: 'weather', bind: { value: 'weather.s33-87_e151-21.report' } };
    assert.deepEqual(kindChoices(weather, () => undefined).map(k => k.kind), ['weather']);
    assert.equal(widgetGroup(weather), 'Weather');
    assert.equal(areaOf('Weather'), 'weather');
    const cpu = { id: 'c', kind: 'value', bind: { value: 'cpu.usage' } };
    assert.ok(!kindChoices(cpu, k => catalog.keys.find(x => x.key === k)).some(k => k.kind === 'weather'));
  });
});

describe('presetsFrom', () => {
  const presets = presetsFrom(catalog, { '0': 'NVIDIA GeForce RTX 4060' });
  const byId = new Map(presets.map(p => [p.id, p]));

  it('lists one entry per piece of data under its area, in a fixed order', () => {
    assert.deepEqual(
      presets.map(p => `${p.group} › ${p.label}`),
      [
        'CPU › Usage',
        'CPU › Temperature',
        'GPU 0 · RTX 4060 › Usage',
        'GPU 0 · RTX 4060 › Temperature',
        'GPU 0 · RTX 4060 › Memory',
        'GPU 0 · RTX 4060 › Memory used',
        'GPU 0 · RTX 4060 › Memory total',
        'GPU 0 · RTX 4060 › Name',
        'Audio › Volume',
        'Audio › Output',
        'Network › Download',
        'Network › Upload',
        'Network › Adapter',
        'Disk C: › Usage',
        'Disk C: › Activity',
        'Disk C: › Used',
        'Disk C: › Free',
        'Disk C: › Total',
        'Disk C: › Name',
        'Disk C: › Read',
        'Disk C: › Write',
        'System › Uptime',
        'Battery › Level',
        'Battery › Time left',
        'Battery › Plugged in',
        'Other › disk.free',
      ],
    );
  });

  it('a card\'s video memory: a ring with the GBs under it, and the GBs on their own with titles', () => {
    assert.deepEqual(byId.get('gpu.0.memory.usage')!.widget, {
      kind: 'gauge',
      title: 'GPU 0 memory',
      bind: { value: 'gpu.0.memory.usage', detail1: 'gpu.0.memory.used', detail2: 'gpu.0.memory.total' },
      config: { warning: 90, critical: 98 },
    });
    assert.equal(byId.get('gpu.0.memory.used')!.widget.title, 'GPU 0 memory used');
    assert.equal(byId.get('gpu.0.memory.total')!.widget.title, 'GPU 0 memory total');
  });

  it('the CPU power and fan: numbers with their chart, after the temperature', () => {
    const cpu = presetsFrom({
      keys: [key('cpu.temp', 'number', { unit: '°C' }), key('cpu.fan', 'number', { unit: 'rpm' }), key('cpu.power', 'number', { unit: 'W' })],
      actions: [],
    });
    assert.deepEqual(cpu.map(p => `${p.group} › ${p.label}`), ['CPU › Temperature', 'CPU › Power', 'CPU › Fan']);
    assert.deepEqual(cpu[1].widget, { kind: 'value', title: 'CPU power', bind: { value: 'cpu.power' }, config: { chart: true } });
    assert.deepEqual(cpu[2].widget, { kind: 'value', title: 'CPU fan', bind: { value: 'cpu.fan' }, config: { chart: true } });
  });

  it('a card\'s power and fan: the watts as a number with its chart, the fan on a ring with its speed under it', () => {
    const card = presetsFrom(
      {
        keys: [
          key('gpu.0.usage', 'number', { unit: '%' }),
          key('gpu.0.power', 'number', { unit: 'W', state: 'unsupported', reason: 'GPU 0, RTX 4060 does not report its power draw' }),
          key('gpu.0.fan.rpm', 'number', { unit: 'rpm' }),
          key('gpu.0.fan.percent', 'number', { unit: '%' }),
        ],
        actions: [],
      },
      { '0': 'NVIDIA GeForce RTX 4060' },
    );
    assert.deepEqual(
      card.map(p => `${p.group} › ${p.label}`),
      ['GPU 0 · RTX 4060 › Usage', 'GPU 0 · RTX 4060 › Power', 'GPU 0 · RTX 4060 › Fan', 'GPU 0 · RTX 4060 › Fan speed'],
    );
    const of = (id: string) => card.find(p => p.id === id)!;
    assert.deepEqual(of('gpu.0.power').widget, { kind: 'value', title: 'GPU 0 power', bind: { value: 'gpu.0.power' }, config: { chart: true } });
    assert.equal(of('gpu.0.power').state, 'unsupported', 'listed greyed out on a card that does not measure it');
    assert.deepEqual(of('gpu.0.fan.percent').widget, {
      kind: 'gauge',
      title: 'GPU 0 fan',
      bind: { value: 'gpu.0.fan.percent', detail1: 'gpu.0.fan.rpm' },
    });
    assert.deepEqual(of('gpu.0.fan.rpm').widget, { kind: 'value', title: 'GPU 0 fan speed', bind: { value: 'gpu.0.fan.rpm' } });
  });

  it('every other ready-made widget of a drive has a title with its letter', () => {
    const titles = ['used', 'free', 'total', 'name', 'read', 'write'].map(what => byId.get('disk.c.' + what)!.widget.title);
    assert.deepEqual(titles, ['C: used', 'C: free', 'C: total', 'C: name', 'C: read', 'C: write']);
  });

  it('a drive: its space on a ring with the free space, its activity with read and write', () => {
    assert.deepEqual(byId.get('disk.c.usage')!.widget, {
      kind: 'gauge',
      title: 'C:',
      bind: { value: 'disk.c.usage', detail1: 'disk.c.free' },
      config: { warning: 85, critical: 95 },
    });
    assert.deepEqual(byId.get('disk.c.active')!.widget, {
      kind: 'value',
      title: 'C: activity',
      bind: { value: 'disk.c.active', detail1: 'disk.c.read', detail2: 'disk.c.write' },
    });
  });

  it('the uptime is a value; the battery a ring with the time left and whether it is plugged in, without levels', () => {
    assert.deepEqual(byId.get('system.uptime')!.widget, { kind: 'value', title: 'Uptime', bind: { value: 'system.uptime' } });
    assert.deepEqual(byId.get('battery.level')!.widget, {
      kind: 'gauge',
      title: 'Battery',
      bind: { value: 'battery.level', detail1: 'battery.remaining', detail2: 'battery.plugged' },
    });
  });

  it('the battery\'s time left and whether it is plugged in are values with titles of their own', () => {
    assert.deepEqual(byId.get('battery.remaining')!.widget, { kind: 'value', title: 'Battery time', bind: { value: 'battery.remaining' } });
    assert.deepEqual(byId.get('battery.plugged')!.widget, { kind: 'value', title: 'Power', bind: { value: 'battery.plugged' } });
  });

  it('a speed is a value with an arrow in its title; the download shows the upload too', () => {
    assert.deepEqual(byId.get('net.down')!.widget, { kind: 'value', title: '↓ Download', bind: { value: 'net.down', detail1: 'net.up' } });
    assert.deepEqual(byId.get('net.up')!.widget, { kind: 'value', title: '↑ Upload', bind: { value: 'net.up' } });
  });

  it('the ping is a number with its chart, the loss under it and levels for a slow answer; the loss and the host titled', () => {
    const ping = presetsFrom({
      keys: [
        key('net.down', 'number', { unit: 'bit/s' }),
        key('net.ping.time', 'number', { unit: 'ms', cost: 'onDemand' }),
        key('net.ping.loss', 'number', { unit: '%', cost: 'onDemand' }),
        key('net.ping.host', 'string', { cost: 'onDemand' }),
      ],
      actions: [],
    });
    assert.deepEqual(ping.map(p => `${p.group} › ${p.label}`), ['Network › Download', 'Network › Ping', 'Network › Ping loss', 'Network › Ping host']);
    const byKey = new Map(ping.map(p => [p.id, p.widget]));
    assert.deepEqual(byKey.get('net.ping.time'), {
      kind: 'value',
      title: 'Ping',
      bind: { value: 'net.ping.time', detail1: 'net.ping.loss' },
      config: { warning: 80, critical: 150, chart: true },
    });
    assert.deepEqual(byKey.get('net.ping.loss'), { kind: 'gauge', title: 'Ping loss', bind: { value: 'net.ping.loss' }, config: { warning: 5, critical: 20 } });
    assert.deepEqual(byKey.get('net.ping.host'), { kind: 'value', title: 'Ping host', bind: { value: 'net.ping.host' } });
  });

  it('sets the usual form, the data, the actions and fitting options', () => {
    assert.deepEqual(byId.get('audio.volume')!.widget, {
      kind: 'slider',
      title: 'Volume',
      bind: { value: 'audio.volume', set: 'audio.setVolume' },
    });
    assert.deepEqual(
      byId.get('cpu.temp')!.widget,
      { kind: 'gauge', title: 'CPU temp', bind: { value: 'cpu.temp' }, config: { warning: 80, critical: 90 } },
      'the unit comes from the data; the levels are a starting point',
    );
    assert.deepEqual(byId.get('cpu.usage')!.widget.config, { warning: 80, critical: 95 });
    assert.deepEqual(byId.get('cpu.usage')!.widget.bind, { value: 'cpu.usage' }, 'without its temperature');
    assert.deepEqual(byId.get('gpu.0.usage')!.widget.bind, { value: 'gpu.0.usage' });
    assert.deepEqual(byId.get('cpu.temp')!.widget.bind, { value: 'cpu.temp' });
    assert.equal(byId.get('disk.free')!.widget.config, undefined, 'no starting levels for other keys');
    assert.equal(byId.get('disk.free')!.widget.kind, 'gauge', 'a percentage is shown on a ring');
    assert.equal(byId.get('gpu.0.name')!.widget.kind, 'value');
    const fans = presetsFrom({ keys: [key('fan.speed', 'number', { unit: 'rpm' })], actions: [] });
    assert.equal(fans[0].widget.kind, 'value', 'a number without a known range has no ring');
    const used = presetsFrom({ keys: [key('ram.used', 'number', { unit: 'B', maxKey: 'ram.total' })], actions: [] });
    assert.equal(used[0].widget.kind, 'gauge', 'memory in use fills a ring up to the total');
  });

  it('knows the starting levels of CPU, RAM and GPU data', () => {
    assert.deepEqual(startLevels('cpu.usage'), { warning: 80, critical: 95 });
    assert.deepEqual(startLevels('gpu.1.temp'), { warning: 80, critical: 90 });
    assert.equal(startLevels('disk.free'), undefined);
  });

  it('finds ready-made widgets by name, heading, data, description or kind', () => {
    const found = (query: string) => searchPresets(presets, query).map(p => p.id);
    assert.deepEqual(found('gpu temp'), ['gpu.0.temp']);
    assert.deepEqual(
      found('RTX'),
      ['gpu.0.usage', 'gpu.0.temp', 'gpu.0.memory.usage', 'gpu.0.memory.used', 'gpu.0.memory.total', 'gpu.0.name'],
      'the card name is in the heading',
    );
    assert.deepEqual(found('slider'), ['audio.volume']);
    assert.deepEqual(found('About disk.free'), ['disk.free'], 'the description');
    assert.equal(found('').length, presets.length);
    assert.deepEqual(found('fan'), []);
  });

  it('the microphone under its own heading after Audio: its mute as a switch, its volume as a slider, the choice of microphone', () => {
    const mic = presetsFrom({
      keys: [
        key('audio.volume', 'number', { unit: '%' }),
        key('net.down', 'number', { unit: 'bit/s' }),
        key('mic.volume', 'number', { unit: '%' }),
        key('mic.muted', 'bool'),
        key('mic.device', 'object'),
        key('mic.devices', 'list'),
      ],
      actions: [action('audio.setVolume'), action('mic.setVolume'), action('mic.setMute'), action('mic.setDefaultDevice')],
    });
    assert.deepEqual(mic.map(p => `${p.group} › ${p.label}`), [
      'Audio › Volume',
      'Microphone › Mute',
      'Microphone › Volume',
      'Microphone › Input',
      'Network › Download',
    ]);
    const of = (id: string) => mic.find(p => p.id === id)!.widget;
    assert.deepEqual(of('mic.muted'), {
      kind: 'toggle',
      title: 'Mic',
      bind: { value: 'mic.muted', set: 'mic.setMute' },
      config: { onLabel: 'Muted', offLabel: 'On' },
    });
    assert.deepEqual(of('mic.volume'), { kind: 'slider', title: 'Mic volume', bind: { value: 'mic.volume', set: 'mic.setVolume' } });
    assert.deepEqual(of('mic.device'), {
      kind: 'select',
      title: 'Mic input',
      bind: { options: 'mic.devices', value: 'mic.device', set: 'mic.setDefaultDevice' },
    });
  });

  it('Now playing under Media after the microphone', () => {
    const media = presetsFrom({
      keys: [key('audio.volume', 'number', { unit: '%' }), key('mic.muted', 'bool'), key('media.now', 'object'), key('net.down', 'number', { unit: 'bit/s' })],
      actions: [action('audio.setVolume'), action('mic.setMute'), action('media.playPause')],
    });
    assert.deepEqual(media.map(p => `${p.group} › ${p.label}`), ['Audio › Volume', 'Microphone › Mute', 'Media › Now playing', 'Network › Download']);
    assert.deepEqual(media.find(p => p.id === 'media.now')!.widget, { kind: 'media', bind: { value: 'media.now' } });
  });

  it('leaves out what needs a missing action, and lists that are used by another widget', () => {
    assert.equal(byId.has('audio.muted'), false);
    assert.equal(byId.has('audio.devices'), false);
  });

  it('carries the state of the data, so the editor can say what needs setup', () => {
    assert.deepEqual([byId.get('cpu.temp')!.state, byId.get('cpu.temp')!.reason], ['needsSetup', 'Start LibreHardwareMonitor']);
    assert.deepEqual(byId.get('cpu.temp')!.steps, ['Start it'], 'with the steps to set it up');
    assert.equal(byId.get('cpu.usage')!.state, 'available', 'extra data that needs setup does not make the widget need it');
    const ram = presetsFrom({ keys: [key('ram.usage', 'number', { unit: '%' }), key('ram.used', 'number', { unit: 'B' })], actions: [] });
    assert.deepEqual(ram[0].widget.bind, { value: 'ram.usage', detail1: 'ram.used' }, 'only the extra data the PC has');
    assert.deepEqual(ram.map(p => p.id), ['ram.usage', 'ram.used'], 'extra data is still offered on its own');
  });
});

describe('groupedKeys', () => {
  it('lists keys under their headings in the order of the ready-made list, Other last', () => {
    const keys = ['audio.volume', 'media.now', 'mic.muted', 'disk.free', 'battery.level', 'system.uptime', 'disk.c.usage', 'net.down', 'ram.total', 'gpu.1.usage', 'cpu.usage', 'gpu.0.temp', 'cpu.temp'].map(k => ({ key: k }));
    assert.deepEqual(
      groupedKeys(keys, { '0': 'NVIDIA GeForce RTX 4060' }).map(g => `${g.group}: ${g.keys.map(k => k.key).join(', ')}`),
      ['CPU: cpu.usage, cpu.temp', 'GPU 0 · RTX 4060: gpu.0.temp', 'GPU 1: gpu.1.usage', 'Memory: ram.total', 'Audio: audio.volume', 'Microphone: mic.muted', 'Media: media.now', 'Network: net.down', 'Disk C:: disk.c.usage', 'System: system.uptime', 'Battery: battery.level', 'Other: disk.free'],
    );
    assert.deepEqual(
      groupedKeys(keys, {}, 'gpu.1.temp').map(g => g.group),
      ['GPU 1', 'CPU', 'GPU 0', 'Memory', 'Audio', 'Microphone', 'Media', 'Network', 'Disk C:', 'System', 'Battery', 'Other'],
      'for extra data the area of the main data first',
    );
  });

  it('finds keys by any words of the key, the description or the heading', () => {
    const groups = groupedKeys(
      [
        { key: 'cpu.temp', description: 'CPU temperature' },
        { key: 'gpu.0.temp', description: 'GPU temperature' },
        { key: 'ram.used', description: 'Physical memory in use' },
      ],
      { '0': 'NVIDIA GeForce RTX 4060' },
    );
    const found = (query: string) => searchGroups(groups, query).flatMap(g => g.keys.map(k => k.key));
    assert.deepEqual(found('temp'), ['cpu.temp', 'gpu.0.temp']);
    assert.deepEqual(found('RTX temp'), ['gpu.0.temp'], 'the card name is in the heading');
    assert.deepEqual(found('memory in use'), ['ram.used']);
    assert.deepEqual(found('  '), ['cpu.temp', 'gpu.0.temp', 'ram.used']);
    assert.deepEqual(searchGroups(groups, 'fan'), []);
  });
});

describe('shortCardName', () => {
  it('keeps the part that tells cards apart', () => {
    assert.equal(shortCardName('NVIDIA GeForce RTX 4060'), 'RTX 4060');
    assert.equal(shortCardName('AMD Radeon RX 7800 XT'), 'RX 7800 XT');
    assert.equal(shortCardName('Intel(R) UHD Graphics 770'), 'UHD Graphics 770');
  });
});

describe('the AI sessions', () => {
  it('are on the PC, on a widget of their own, and ask for the sound only with a message', () => {
    const presets = presetsFrom({ keys: [key('ai.sessions', 'object'), key('claude.limits', 'object')], actions: [] });
    const [ready] = presets.filter(p => p.group === 'AI sessions');
    assert.deepEqual([ready.source, ready.widget.kind, areaOf(ready.group)], ['PC', 'sessions', 'sessions']);
    assert.deepEqual(widgetProblems({ id: 'w', ...ready.widget }), []);
    assert.deepEqual(startOf(presets, ready.widget), ready.widget);
    const sound = findWidgetKind('sessions')!.options.find(o => o.name === 'alertSound')!;
    const shown = (alert?: string) => optionShown(sound, { id: 'w', ...ready.widget, config: alert ? { alert } : {} }, undefined);
    assert.deepEqual([shown(), shown('waiting'), shown('done')], [false, true, true]);
  });
});

describe('the limits of AI plans', () => {
  const claude = {
    keys: [key('codex.limits', 'object'), key('codex.30d.used', 'number', { unit: '%' }), key('claude.limits', 'object'), key('claude.5h.used', 'number', { unit: '%' }), key('claude.7d.used', 'number', { unit: '%' }), key('cpu.usage', 'number', { unit: '%' })],
    actions: [],
  };
  const presets = presetsFrom(claude);

  it('of OpenCode Go are three, under a heading of their own after Codex', () => {
    const keys = ['opencode.30d.used', 'opencode.limits', 'opencode.5h.used', 'opencode.7d.used', 'codex.limits'].map(k => (k.endsWith('.limits') ? key(k, 'object') : key(k, 'number', { unit: '%' })));
    const all = presetsFrom({ keys, actions: [] });
    assert.deepEqual(all.map(p => [p.group, p.label, p.widget.kind]), [
      ['Codex', 'Limits', 'codex'],
      ['OpenCode', 'Limits', 'opencode'],
      ['OpenCode', '5-hour limit used', 'gauge'],
      ['OpenCode', '7-day limit used', 'gauge'],
      ['OpenCode', 'Monthly limit used', 'gauge'],
    ]);
    assert.deepEqual(widgetProblems({ id: 'w', ...all[1].widget }), []);
    assert.equal(areaOf('OpenCode'), 'opencode');
    assert.deepEqual(groupedKeys(keys).map(g => g.group), ['Codex', 'OpenCode']);
  });

  it('are under Online: both on a widget of their own, and each as a reading', () => {
    const own = presets.filter(p => p.group === 'Claude');
    assert.deepEqual(own.map(p => [p.source, p.label, p.widget.kind]), [
      ['Online', 'Limits', 'claude'],
      ['Online', '5-hour limit used', 'gauge'],
      ['Online', '7-day limit used', 'gauge'],
    ]);
    assert.equal(presets.find(p => p.id === 'cpu.usage')?.source, 'PC');
    assert.deepEqual(presets.filter(p => p.group === 'Codex').map(p => [p.source, p.label, p.widget.kind]), [
      ['Online', 'Limits', 'codex'],
      ['Online', '30-day limit used (free plan)', 'gauge'],
    ]);
    assert.deepEqual(presets.filter(p => p.source === 'Online').map(p => p.group), ['Claude', 'Claude', 'Claude', 'Codex', 'Codex']);
    assert.deepEqual([areaOf('Claude'), areaOf('Codex')], ['claude', 'codex']);
    assert.deepEqual(widgetProblems({ id: 'w', ...own[0].widget }), []);
    assert.deepEqual(startOf(presets, own[0].widget), own[0].widget);
  });

  it('ask for the sound of the message only when there is one', () => {
    const sound = findWidgetKind('claude')!.options.find(o => o.name === 'alertSound')!;
    const shown = (alert?: string) => optionShown(sound, { id: 'w', kind: 'claude', bind: { value: 'claude.limits' }, config: alert ? { alert } : {} }, undefined);
    assert.deepEqual([shown(), shown('none'), shown('critical'), shown('warning')], [false, false, true, true]);
  });

  it('together are only this kind, and other data never is', () => {
    const infoOf = (k: string) => claude.keys.find(x => x.key === k);
    const kinds = (value: string) => kindChoices({ id: 'w', kind: 'x', bind: { value } }, infoOf).map(k => k.kind);
    assert.deepEqual([kinds('claude.limits'), kinds('codex.limits')], [['claude'], ['codex']]);
    assert.ok(kinds('claude.5h.used').includes('gauge') && !kinds('claude.5h.used').includes('claude'));
  });
});

describe('the headings of the widget list', () => {
  it('have the icon of their area', () => {
    const areas = ['CPU', 'GPU 0 · RTX 4060', 'GPU 1', 'Memory', 'Audio', 'Microphone', 'Media', 'Network', 'Disk C:', 'Disk D:', 'System', 'Battery', 'Other'].map(areaOf);
    assert.deepEqual(areas, ['cpu', 'gpu', 'gpu', 'memory', 'audio', 'microphone', 'media', 'network', 'disk', 'disk', 'system', 'battery', 'other']);
  });

  it('are closed at the start; a search opens every heading it finds something under', () => {
    assert.equal(groupExpanded('CPU', '', new Set()), false);
    assert.equal(groupExpanded('CPU', '', new Set(['CPU'])), true);
    assert.equal(groupExpanded('CPU', 'temp', new Set()), true);
    assert.equal(groupExpanded('CPU', '   ', new Set()), false, 'spaces are no search');
  });
});
