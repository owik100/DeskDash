import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect } from 'react';

import { useDashboardId } from '@/lib/dashboard-context';
import type { Dashboard, DashboardWidget } from '@/lib/protocol/types';
import { useData } from '@/lib/use-data';
import { serverStatus, widgetRef, widgetSoundDelay } from '@/lib/widget-logic';

/** Length of assets/sounds/critical.wav. */
const SOUND_MS = 920;
/** Quiet between two sounds while a widget stays critical (user's decision 2026-12-05). */
const PAUSE_MS = 3000;

let player: AudioPlayer | undefined;

/**
 * Plays the alert once (assets/sounds/critical.wav, made for DeskDash). The player is made on first use; the sound
 * plays also with the ringer silenced (the user turned it on for the widget) and only lowers other apps' audio.
 */
function playOnce() {
  try {
    if (!player) {
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
      player = createAudioPlayer(require('@/assets/sounds/critical.wav'));
    }
    const p = player;
    p.seekTo(0)
      .then(() => p.play())
      .catch(() => {});
  } catch {
    // No sound on this device: the card still shows the state.
  }
}

/**
 * The widgets whose sound is due, and one loop for all of them: the sound, a pause, the sound again, as long as any
 * of them stays critical. Several widgets at once give one sound, not a chord.
 */
const ringing = new Set<string>();
let loop: ReturnType<typeof setTimeout> | undefined;

function ring() {
  playOnce();
  loop = setTimeout(ring, SOUND_MS + PAUSE_MS);
}

function startRinging(ref: string) {
  ringing.add(ref);
  if (loop === undefined) ring();
}

function stopRinging(ref: string) {
  ringing.delete(ref);
  if (ringing.size === 0 && loop !== undefined) {
    clearTimeout(loop);
    loop = undefined;
  }
}

/**
 * Watches every widget of the dashboard with a sound, on every page (not only the one on screen). When one stays
 * critical for its time, the alert starts and repeats until no such widget is critical any more. The status is the
 * server's; the phone only measures how long it lasts, from when the app saw it. Stale values do not count.
 */
export function CriticalSounds({ dashboard }: { dashboard: Dashboard }) {
  const widgets = dashboard.pages.flatMap(page => page.widgets).filter(w => widgetSoundDelay(w) !== undefined);
  return widgets.map(widget => <SoundWatch key={widget.id} widget={widget} />);
}

function SoundWatch({ widget }: { widget: DashboardWidget }) {
  const dashboardId = useDashboardId();
  const value = useData(widget.bind.value ?? '');
  const critical = value?.stale !== true && serverStatus(value, dashboardId, widget.id) === 'critical';
  const delay = widgetSoundDelay(widget);
  const ref = widgetRef(dashboardId ?? '', widget.id);

  // Starts the wait when the widget turns critical; leaving critical (or the widget going away) stops its sound.
  useEffect(() => {
    if (!critical || delay === undefined) return;
    const timer = setTimeout(() => startRinging(ref), delay * 1000);
    return () => {
      clearTimeout(timer);
      stopRinging(ref);
    };
  }, [critical, delay, ref]);

  return null;
}
