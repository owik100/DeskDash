/// <reference types="node" />
import assert from 'node:assert/strict';
import { crc32, inflateSync } from 'node:zlib';
import { describe, test } from 'node:test';

import { readMediaNow } from '../media.ts';
import {
  DEMO_APPS,
  DEMO_TRACKS,
  chooseSource,
  demoArtUri,
  demoMediaNow,
  initialMedia,
  isDemoMedia,
  mediaAt,
  nextTrack,
  playPause,
  previousTrack,
  seekTrack,
  setAppVolume,
  type DemoMedia,
} from './demo-media.ts';

// Run with: npm test

const T = 1_800_000_000;
const PLAYER = DEMO_APPS[0];
const total = PLAYER.tracks.reduce((sum, track) => sum + track.duration, 0);

/** The demo's start with the player at a track and second; the browser paused, as at the start. */
function player(track: number, playing: boolean, at: number): DemoMedia {
  const media = initialMedia();
  media.players[0] = { ...media.players[0], track, playing, at };
  return media;
}

const now = (media: DemoMedia, t = T) => readMediaNow(demoMediaNow(media, t))!;

describe('the demo music player', () => {
  test("plays the player's tracks one after another, round and round", () => {
    const start = player(0, true, T);
    assert.deepEqual(mediaAt(start, T + 10), { app: 0, track: 0, position: 10 });
    assert.deepEqual(mediaAt(start, T + PLAYER.tracks[0].duration), { app: 0, track: 1, position: 0 });
    assert.deepEqual(mediaAt(start, T + total + 5), { app: 0, track: 0, position: 5 });
    assert.ok(isDemoMedia(initialMedia()));
  });

  test('media.now is what the server sends: whole seconds, the controls the app has, the apps, its volume', () => {
    const playing = now(player(1, true, T), T + 42);
    assert.equal(playing.title, PLAYER.tracks[1].title);
    assert.equal(playing.position, 42);
    assert.equal(playing.duration, PLAYER.tracks[1].duration);
    assert.deepEqual([playing.canPlayPause, playing.canPrev, playing.canNext], [true, true, true]);
    assert.deepEqual(playing.sources, [
      { id: 'DemoPlayer.exe', name: 'Demo Player', playing: true },
      { id: 'Browser', name: 'Browser', playing: false },
    ]);
    assert.equal(playing.auto, true);
    assert.equal(playing.volume, 80);
    assert.ok(DEMO_TRACKS.some(track => track.art === null), 'one track shows how a card without a cover looks');
  });

  test('pause keeps the place; play goes on from it', () => {
    const paused = playPause(player(0, true, T), T + 20);
    assert.deepEqual(mediaAt(paused, T + 500), { app: 0, track: 0, position: 20 });
    const playing = playPause(paused, T + 500);
    assert.deepEqual(mediaAt(playing, T + 503), { app: 0, track: 0, position: 23 });
  });

  test('next starts the next track; previous restarts the track, or goes back one in its first seconds', () => {
    const playing = player(1, true, T);
    assert.deepEqual(mediaAt(nextTrack(playing, T + 60), T + 61), { app: 0, track: 0, position: 1 }, 'after the last, the first');
    assert.deepEqual(mediaAt(previousTrack(playing, T + 60), T + 60), { app: 0, track: 1, position: 0 });
    assert.deepEqual(mediaAt(previousTrack(playing, T + 1), T + 1), { app: 0, track: 0, position: 0 });
    assert.deepEqual(mediaAt(previousTrack(player(0, false, 0), T), T), { app: 0, track: 1, position: 0 }, 'before the first, the last');
  });

  test('seek goes to a place in the track that plays, kept inside it, and keeps playing or paused', () => {
    const playing = player(0, true, T);
    assert.deepEqual(mediaAt(seekTrack(playing, T + 10, 120), T + 12), { app: 0, track: 0, position: 122 });
    assert.deepEqual(mediaAt(seekTrack(playing, T + 10, 9999), T + 10), { app: 0, track: 1, position: 0 }, 'past the end, playing: the track ends');
    const paused = seekTrack(player(0, false, 5), T, 60.4);
    assert.deepEqual(mediaAt(paused, T + 100), { app: 0, track: 0, position: 60 });
    assert.equal(now(playing).canSeek, true);
  });

  test('choosing the browser shows its radio, one track: no previous or next; auto goes back', () => {
    const browser = chooseSource(initialMedia(), 'Browser')!;
    const radio = now(browser);
    assert.equal(radio.title, 'Night Shift Radio, live');
    assert.equal(radio.playing, false);
    assert.equal(radio.auto, false);
    assert.deepEqual([radio.canPrev, radio.canNext], [false, false]);
    assert.equal(radio.volume, 100);
    assert.equal(now(chooseSource(browser, 'auto')!).title, PLAYER.tracks[0].title);
    assert.equal(chooseSource(initialMedia(), 'Nope.exe'), null);
  });

  test('auto follows the app that last started playing, and stays on it when it is paused', () => {
    const browserPlays = playPause(chooseSource(initialMedia(), 'Browser')!, T);
    const auto = chooseSource(browserPlays, 'auto')!;
    assert.equal(now(auto).title, 'Night Shift Radio, live', 'the browser started last');
    assert.equal(now(playPause(auto, T + 5)).title, 'Night Shift Radio, live', 'paused, it stays');
  });

  test("the volume is the shown app's own", () => {
    const quieter = setAppVolume(initialMedia(), 33.4);
    assert.equal(now(quieter).volume, 33);
    assert.equal(now(chooseSource(quieter, 'Browser')!).volume, 100);
    assert.equal(now(setAppVolume(initialMedia(), 140)).volume, 100);
  });

  test('a track with a cover has its color in media.now, one without has none', () => {
    for (const [app, demoApp] of DEMO_APPS.entries()) {
      for (const [index, track] of demoApp.tracks.entries()) {
        const media = chooseSource(initialMedia(), demoApp.source.id)!;
        media.players[app] = { ...media.players[app], track: index, playing: false, at: 0 };
        assert.equal(now(media).color, track.art === null ? null : track.color, track.title);
        if (track.art !== null) assert.match(track.color ?? '', /^#[0-9a-f]{6}$/, track.title);
      }
    }
  });

  test('what is stored is checked: the shape of this demo only', () => {
    assert.ok(isDemoMedia({ ...initialMedia(), chosen: 1 }));
    const older = { track: 2, playing: false, at: 12 };
    const wrong = [
      null,
      {},
      older,
      { ...initialMedia(), chosen: 2 },
      { ...initialMedia(), players: [initialMedia().players[0]] },
      { ...initialMedia(), players: [{ ...initialMedia().players[0], track: 2 }, initialMedia().players[1]] },
      { ...initialMedia(), players: [{ ...initialMedia().players[0], volume: 101 }, initialMedia().players[1]] },
    ];
    for (const value of wrong) assert.equal(isDemoMedia(value), false, JSON.stringify(value));
  });

  test('the covers are real PNGs of 64 × 64', () => {
    for (const id of DEMO_TRACKS.map(track => track.art).filter(art => art !== null)) {
      const bytes = Buffer.from(demoArtUri(id)!.split(',')[1], 'base64');
      assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [64, 64]);
      // The pixels inflate (the zlib checksum holds) to a row of 1 + 3 × 64 bytes each.
      const length = bytes.readUInt32BE(33);
      assert.equal(bytes.toString('latin1', 37, 41), 'IDAT');
      assert.equal(inflateSync(bytes.subarray(41, 41 + length)).length, 64 * (1 + 3 * 64));
      assert.equal(crc32(bytes.subarray(37, 41 + length)), bytes.readUInt32BE(41 + length), 'the chunk checksum holds');
    }
  });
});
