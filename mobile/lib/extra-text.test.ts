import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { demoValues, initialAudio } from './demo/demo-data.ts';
import { demoWeather } from './demo/demo-weather.ts';
import { extraText } from './extra-text.ts';
import type { DashboardWidget, JsonValue } from './protocol/types';

const KRAKOW = 'weather.n50-06_e19-94.report';
const LONDON = 'weather.n51-51_w0-13.report';

const widget = (bind: Record<string, string>, config?: Record<string, JsonValue>): DashboardWidget => ({ id: 'w', kind: 'gauge', bind, config });

describe('extra data', () => {
  it('any reading is its label and value, as before', () => {
    const w = widget({ value: 'cpu.usage', detail1: 'cpu.temp' });
    assert.deepEqual(extraText(w, 'cpu.temp', 'cpu.usage', { v: 54.2 }, { unit: '°C', precision: 0 }), { label: 'TEMP', short: 'TEMP', value: '54°C' });
  });

  it('what plays: the title and the artist, whether it is paused, or that nothing plays', () => {
    const w = widget({ detail1: 'media.now' });
    const text = (v: JsonValue) => extraText(w, 'media.now', undefined, { v }, undefined);
    assert.deepEqual(text({ title: 'Song', artist: 'Band', playing: true }), { label: 'NOW PLAYING', short: '♪', value: 'Song · Band' });
    assert.deepEqual(text({ title: 'Song', artist: null, playing: false }), { label: 'PAUSED', short: 'PAUSED', value: 'Song' });
    assert.equal(text({ title: '', source: { id: 'x', name: 'Browser' }, playing: true }).value, 'Browser');
    assert.equal(text(null).value, 'Nothing playing');
    assert.equal(extraText(w, 'media.now', undefined, undefined, undefined).value, '—', 'not known yet');
    assert.match(text(demoValues(1_800_000_000, initialAudio())['media.now']).value, / · /);
  });

  it('the Claude limits: both percentages used, or a dash', () => {
    const w = widget({ value: 'cpu.usage', detail1: 'claude.limits' });
    const NOW = 1_800_000_000;
    const text = (v: JsonValue) => extraText(w, 'claude.limits', 'cpu.usage', { v }, undefined, undefined, NOW * 1000);
    const [five, seven] = [{ minutes: 300, used: 8, resetsAt: NOW + 60 }, { minutes: 10080, used: 25, resetsAt: NOW + 600 }];
    const limits = { windows: [five, seven], problem: null };
    assert.deepEqual(text(limits), { label: 'CLAUDE USED', short: 'CLAUDE', value: '5h 8% · 7d 25%' });
    assert.equal(text({ ...limits, windows: [{ ...five, used: 90, resetsAt: NOW }, seven] }).value, '5h — · 7d 25%', 'started again since');
    assert.equal(text({ windows: [], problem: 'noPlan' }).value, '—');
    assert.equal(text({ ...limits, windows: [seven] }).value, '7d 25%', 'a plan without the 5-hour limit');
    assert.equal(text({ ...limits, windows: [] }).value, '—');
    assert.equal(text(null).value, '—');
    assert.equal(extraText(w, 'claude.5h.used', 'cpu.usage', { v: 8 }, { unit: '%', precision: 0 }).label, 'CLAUDE 5H USED');
    const codex = extraText(widget({ value: 'cpu.usage', detail1: 'codex.limits' }), 'codex.limits', 'cpu.usage', { v: { windows: [{ minutes: 43200, used: 3, resetsAt: null }], problem: null } }, undefined);
    assert.deepEqual(codex, { label: 'CODEX USED', short: 'CODEX', value: '30d 3%' });
    const three = { windows: [300, 10080, 43200].map((minutes, i) => ({ minutes, used: 10 * i, resetsAt: null })), problem: null };
    assert.equal(extraText(widget({ value: 'cpu.usage', detail1: 'opencode.limits' }), 'opencode.limits', 'cpu.usage', { v: three }, undefined).value, '5h 0% · 7d 10% · 30d 20%');
  });

  it('the AI sessions: how many are in each state', () => {
    const text = (v: JsonValue) => extraText(widget({ value: 'cpu.usage', detail1: 'ai.sessions' }), 'ai.sessions', 'cpu.usage', { v }, undefined);
    const sessions = ['waiting', 'working', 'working'].map((state, i) => ({ id: String(i), state }));
    assert.deepEqual(text({ sessions, problem: null }), { label: 'AI SESSIONS', short: 'AI', value: '1 waiting · 2 working' });
    assert.equal(text({ sessions: [], problem: 'notInstalled' }).value, '—');
    assert.equal(text(null).value, '—');
  });

  it('the weather: the temperature and the sky under the name of its city, in the units chosen', () => {
    const report = { ...(demoWeather(KRAKOW, 1_800_000_000) as Record<string, JsonValue>), temp: 5.4, code: 2, day: false };
    const bind = { value: 'cpu.usage', detail1: KRAKOW, detail2: LONDON };
    const w = widget(bind, { detail1Place: 'Kraków', detail2Place: 'London' });
    assert.deepEqual(extraText(w, KRAKOW, 'cpu.usage', { v: report }, undefined), {
      label: 'KRAKÓW',
      short: 'KRAKÓW',
      value: '5°',
      picture: { sky: 'partly', day: false, words: 'Partly cloudy' },
    });
    assert.equal(extraText(w, LONDON, 'cpu.usage', { v: report }, undefined).label, 'LONDON');
    assert.equal(extraText(widget(bind, { degrees: 'f' }), KRAKOW, 'cpu.usage', { v: report }, undefined).value, '42°');
    assert.deepEqual(extraText(widget(bind), KRAKOW, 'cpu.usage', { v: null }, undefined), { label: 'WEATHER', short: 'WEATHER', value: '—' });
  });
});
