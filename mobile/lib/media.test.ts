import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_URL } from './demo/demo-data.ts';
import { SEEK_NEAR, mediaArtUri, readMediaNow, seekSeconds, shownPosition, trackTime } from './media.ts';

const playing = {
  title: 'Paper Lanterns',
  artist: 'Northwind Quartet',
  album: 'Low Tide',
  source: { id: 'FakePlayer.exe', name: 'Fake Player' },
  playing: true,
  canPlayPause: true,
  canPrev: true,
  canNext: false,
  canSeek: true,
  art: '0123456789abcdef0123456789abcdef',
  color: '#2f6f62',
  position: 12,
  duration: 214,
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
    playing: false,
    canPlayPause: false,
    canPrev: false,
    canNext: false,
    canSeek: false,
    art: null,
    color: null,
    position: null,
    duration: null,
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
