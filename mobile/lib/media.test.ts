import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_URL } from './demo/demo-data.ts';
import { AUTO_SOURCE, SEEK_NEAR, mediaArtUri, readMediaNow, seekSeconds, shownPosition, sourceChoices, trackTime, volumeOwner } from './media.ts';

const playing = {
  title: 'Paper Lanterns',
  artist: 'Northwind Quartet',
  album: 'Low Tide',
  source: { id: 'FakePlayer.exe', name: 'Fake Player' },
  sources: [
    { id: 'FakePlayer.exe', name: 'Fake Player', playing: true },
    { id: 'MSEdge', name: 'Edge', playing: false },
  ],
  auto: true,
  playing: true,
  canPlayPause: true,
  canPrev: true,
  canNext: false,
  canSeek: true,
  art: '0123456789abcdef0123456789abcdef',
  color: '#2f6f62',
  position: 12,
  duration: 214,
  volume: 80,
};

test('readMediaNow takes the server value as it is', () => {
  assert.deepEqual(readMediaNow(playing), playing);
});

test('readMediaNow: nothing playing, or not a media value, gives null', () => {
  for (const value of [null, undefined, 'x', 3, [], true]) assert.equal(readMediaNow(value), null, String(value));
});

test('readMediaNow fills what is missing or of a wrong type with nothing', () => {
  assert.deepEqual(readMediaNow({ title: 7, artist: '  ', source: 'x', position: 3 }), {
    title: '',
    artist: null,
    album: null,
    source: { id: '', name: '' },
    sources: [],
    auto: true,
    playing: false,
    canPlayPause: false,
    canPrev: false,
    canNext: false,
    canSeek: false,
    art: null,
    color: null,
    position: null,
    duration: null,
    volume: null,
  });
});

test('readMediaNow keeps the position within the track, and none without a length', () => {
  assert.equal(readMediaNow({ ...playing, position: 300 })?.position, 214);
  assert.equal(readMediaNow({ ...playing, position: null })?.position, 0);
  assert.equal(readMediaNow({ ...playing, duration: null })?.position, null);
});

test('readMediaNow: the color only as #rrggbb, in lower case', () => {
  assert.equal(readMediaNow({ ...playing, color: '#2F6F62' })?.color, '#2f6f62');
  for (const color of ['red', '#fff', 7, null]) assert.equal(readMediaNow({ ...playing, color })?.color, null, String(color));
  const { color: _color, ...older } = playing;
  assert.equal(readMediaNow(older)?.color, null, 'an older server: no color');
});

test('readMediaNow: the apps to choose from, those of a wrong shape left out', () => {
  const now = readMediaNow({ ...playing, sources: [{ id: 'Chrome', name: 'Chrome', playing: true }, { name: 'no id' }, 'x', { id: 'Chrome#2' }] });
  assert.deepEqual(now?.sources, [
    { id: 'Chrome', name: 'Chrome', playing: true },
    { id: 'Chrome#2', name: 'Chrome#2', playing: false },
  ]);
  assert.equal(readMediaNow({ ...playing, auto: false })?.auto, false);
  const { sources: _s, auto: _a, volume: _v, ...older } = playing;
  assert.deepEqual([readMediaNow(older)?.sources, readMediaNow(older)?.auto, readMediaNow(older)?.volume], [[], true, null], 'an older server');
});

test('sourceChoices: Auto first, then the apps, the chosen one marked; nothing to choose with one app', () => {
  const now = readMediaNow({
    ...playing,
    source: { id: 'Chrome#2', name: 'Chrome' },
    sources: [{ id: 'Chrome', name: 'Chrome', playing: false }, { id: 'Chrome#2', name: 'Chrome', playing: true }],
    auto: false,
  })!;
  assert.deepEqual(sourceChoices(now), {
    options: [
      { id: AUTO_SOURCE, label: 'Auto: the app that last started playing' },
      { id: 'Chrome', label: 'Chrome' },
      { id: 'Chrome#2', label: 'Chrome 2 · playing' },
    ],
    selected: 'Chrome#2',
  });
  assert.equal(sourceChoices(readMediaNow(playing)!)?.selected, AUTO_SOURCE);
  assert.equal(sourceChoices(readMediaNow({ ...playing, sources: [playing.sources[0]] })!), null);
});

test("volumeOwner: the app's own when there is one and it can be set, else the PC's", () => {
  const now = readMediaNow(playing);
  const noAppVolume = readMediaNow({ ...playing, volume: null });
  assert.equal(volumeOwner(now, 'app', true, true), 'app');
  assert.equal(volumeOwner(noAppVolume, 'app', true, true), 'pc', 'the app plays no sound now');
  assert.equal(volumeOwner(now, 'app', false, true), 'pc', 'an older server');
  assert.equal(volumeOwner(now, 'pc', true, true), 'pc');
  assert.equal(volumeOwner(noAppVolume, 'app', true, false), null);
  assert.equal(volumeOwner(null, 'app', true, true), 'pc');
});

test('mediaArtUri: the server address with the cover id', () => {
  assert.equal(mediaArtUri('http://192.168.0.10:5267', 'abc'), 'http://192.168.0.10:5267/api/media/art/abc');
  assert.equal(mediaArtUri('http://pc:5267/', 'abc'), 'http://pc:5267/api/media/art/abc');
  assert.equal(mediaArtUri('http://pc:5267', null), undefined);
});

test('trackTime', () => {
  assert.equal(trackTime(0), '0:00');
  assert.equal(trackTime(7.9), '0:07');
  assert.equal(trackTime(205), '3:25');
  assert.equal(trackTime(3729), '1:02:09');
});

test('mediaArtUri in the demo: its own covers as PNG, none for an id it does not have', () => {
  const uri = mediaArtUri(DEMO_URL, 'demo-lanterns');
  assert.match(uri ?? '', /^data:image\/png;base64,/);
  assert.equal(mediaArtUri(DEMO_URL, 'demo-lanterns'), uri, 'made once');
  assert.equal(mediaArtUri(DEMO_URL, 'abc'), undefined);
});

test('canSeek: only when the server says so and the track has a length', () => {
  const base = { title: 'A', source: { id: 'x', name: 'X' }, position: 5, duration: 100 };
  assert.equal(readMediaNow({ ...base, canSeek: true })?.canSeek, true);
  assert.equal(readMediaNow({ ...base, canSeek: true, duration: null })?.canSeek, false);
  assert.equal(readMediaNow(base)?.canSeek, false, 'an older server: no seeking');
});

test('seekSeconds: the share of the bar, in whole seconds of the track, kept inside it', () => {
  assert.equal(seekSeconds(50, 200, 214), 54);
  assert.equal(seekSeconds(-10, 200, 214), 0);
  assert.equal(seekSeconds(250, 200, 214), 214);
  assert.equal(seekSeconds(10, 0, 214), 0);
});

test('shownPosition: the finger, then the place sent until the PC is near it, then the PC', () => {
  assert.equal(shownPosition(30, 120, null), 120);
  assert.equal(shownPosition(30, null, 120), 120, 'the PC has not moved yet');
  assert.equal(shownPosition(120 + SEEK_NEAR, null, 120), 120 + SEEK_NEAR, 'near: the PC again');
  assert.equal(shownPosition(30, null, null), 30);
});
