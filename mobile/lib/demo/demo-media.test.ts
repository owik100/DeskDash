/// <reference types="node" />
import assert from 'node:assert/strict';
import { crc32, inflateSync } from 'node:zlib';
import { describe, test } from 'node:test';

import { readMediaNow } from '../media.ts';
import { DEMO_TRACKS, demoArtUri, demoMediaNow, initialMedia, isDemoMedia, mediaAt, nextTrack, playPause, previousTrack, seekTrack } from './demo-media.ts';

// Run with: npm test

const T = 1_800_000_000;
const total = DEMO_TRACKS.reduce((sum, track) => sum + track.duration, 0);

describe('the demo music player', () => {
  test('plays the tracks one after another, round and round', () => {
    const start = { track: 0, playing: true, at: T };
    assert.deepEqual(mediaAt(start, T + 10), { track: 0, position: 10 });
    assert.deepEqual(mediaAt(start, T + DEMO_TRACKS[0].duration), { track: 1, position: 0 });
    assert.deepEqual(mediaAt(start, T + total + 5), { track: 0, position: 5 });
    assert.ok(isDemoMedia(initialMedia()));
  });

  test('media.now is what the server sends: whole seconds, every control offered', () => {
    const now = readMediaNow(demoMediaNow({ track: 1, playing: true, at: T }, T + 42));
    assert.equal(now?.title, DEMO_TRACKS[1].title);
    assert.equal(now?.position, 42);
    assert.equal(now?.duration, DEMO_TRACKS[1].duration);
    assert.deepEqual([now?.canPlayPause, now?.canPrev, now?.canNext], [true, true, true]);
    assert.ok(DEMO_TRACKS.some(track => track.art === null), 'one track shows how a card without a cover looks');
  });

  test('pause keeps the place; play goes on from it', () => {
    const paused = playPause({ track: 0, playing: true, at: T }, T + 20);
    assert.deepEqual(mediaAt(paused, T + 500), { track: 0, position: 20 });
    const playing = playPause(paused, T + 500);
    assert.deepEqual(mediaAt(playing, T + 503), { track: 0, position: 23 });
  });

  test('next starts the next track; previous restarts the track, or goes back one in its first seconds', () => {
    const playing = { track: 2, playing: true, at: T };
    assert.deepEqual(mediaAt(nextTrack(playing, T + 60), T + 61), { track: 0, position: 1 }, 'after the last, the first');
    assert.deepEqual(mediaAt(previousTrack(playing, T + 60), T + 60), { track: 2, position: 0 });
    assert.deepEqual(mediaAt(previousTrack(playing, T + 1), T + 1), { track: 1, position: 0 });
    assert.deepEqual(mediaAt(previousTrack({ track: 0, playing: false, at: 0 }, T), T), { track: 2, position: 0 }, 'before the first, the last');
  });

  test('seek goes to a place in the track that plays, kept inside it, and keeps playing or paused', () => {
    const playing = { track: 1, playing: true, at: T };
    assert.deepEqual(mediaAt(seekTrack(playing, T + 10, 120), T + 12), { track: 1, position: 122 });
    assert.deepEqual(mediaAt(seekTrack(playing, T + 10, 9999), T + 10), { track: 2, position: 0 }, 'past the end, playing: the track ends');
    const paused = seekTrack({ track: 0, playing: false, at: 5 }, T, 60.4);
    assert.deepEqual(mediaAt(paused, T + 100), { track: 0, position: 60 });
    assert.equal(readMediaNow(demoMediaNow(playing, T))?.canSeek, true);
  });

  test('a track with a cover has its color in media.now, one without has none', () => {
    for (const [index, track] of DEMO_TRACKS.entries()) {
      const now = readMediaNow(demoMediaNow({ track: index, playing: false, at: 0 }, T));
      assert.equal(now?.color, track.art === null ? null : track.color, track.title);
      if (track.art !== null) assert.match(track.color ?? '', /^#[0-9a-f]{6}$/, track.title);
    }
  });

  test('what is stored is checked', () => {
    assert.ok(isDemoMedia({ track: 2, playing: false, at: 12 }));
    for (const value of [null, {}, { track: 3, playing: true, at: 0 }, { track: 0.5, playing: true, at: 0 }, { track: 0, playing: true, at: -1 }]) {
      assert.equal(isDemoMedia(value), false, JSON.stringify(value));
    }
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
