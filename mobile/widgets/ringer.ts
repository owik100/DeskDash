import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * The app's sounds, both made for DeskDash: a widget at critical and a timer that is up. `ms` is the length of the
 * file, `pause` the quiet before it plays again (critical: user's decision 2026-12-05).
 */
const SOUNDS = {
  critical: { source: require('@/assets/sounds/critical.wav'), ms: 920, pause: 3000 },
  timer: { source: require('@/assets/sounds/timer.wav'), ms: 1400, pause: 1000 },
} as const;

export type SoundName = keyof typeof SOUNDS;

const players: Partial<Record<SoundName, AudioPlayer>> = {};

/**
 * Plays a sound once. The player is made on first use; the sound plays also with the ringer silenced (the user turned
 * it on for the widget) and only lowers other apps' audio.
 */
function playOnce(name: SoundName) {
  try {
    if (!players[name]) {
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
      players[name] = createAudioPlayer(SOUNDS[name].source);
    }
    const p = players[name];
    p.seekTo(0)
      .then(() => p.play())
      .catch(() => {});
  } catch {
    // No sound on this device: the screen still shows the state.
  }
}

/**
 * What rings now, and one loop for all of it: the sound, a pause, the sound again, as long as anything rings. Several
 * at once give one sound, not a chord; critical goes before a timer.
 */
const ringing = new Map<string, SoundName>();
let loop: ReturnType<typeof setTimeout> | undefined;

function ring() {
  const name = [...ringing.values()].includes('critical') ? 'critical' : 'timer';
  playOnce(name);
  loop = setTimeout(ring, SOUNDS[name].ms + SOUNDS[name].pause);
}

export function startRinging(ref: string, name: SoundName) {
  ringing.set(ref, name);
  if (loop === undefined) ring();
}

export function stopRinging(ref: string) {
  const name = ringing.get(ref);
  ringing.delete(ref);
  // A timer is stopped with a tap: silent at once, not after the sound.
  if (name === 'timer' && ![...ringing.values()].includes('timer')) players.timer?.pause();
  if (ringing.size === 0 && loop !== undefined) {
    clearTimeout(loop);
    loop = undefined;
  }
}
