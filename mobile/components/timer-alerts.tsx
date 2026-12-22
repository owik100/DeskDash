import { useEffect } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { addMinute, endedText, lengthText, nextEnd, resetCountdown, ringLeft, type Countdown } from '@/lib/timers/timers';
import { timers, useTimerEntries } from '@/lib/timers/use-timers';
import { startRinging, stopRinging } from '@/widgets/ringer';

/** More finished timers than this wait under the ones shown. */
const MAX_SHOWN = 3;

/**
 * Finishes the timers and says so over every screen (mounted once in app/_layout.tsx): a sound and a card with Stop
 * and +1 min, whatever page or screen is open. One wait to the next end, not a tick; when the app was closed or asleep
 * meanwhile, the timers past their end finish as soon as it is back, silent when that was long ago (ringLeft).
 */
export function TimerAlerts() {
  const entries = useTimerEntries();
  const next = nextEnd(entries.values());

  useEffect(() => {
    if (next === undefined) return;
    // A little after the end: a wait may be a moment short, and an early look would find nothing.
    const timer = setTimeout(() => timers.settle(Date.now()), Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [next]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') timers.settle(Date.now());
    });
    return () => sub.remove();
  }, []);

  const done = [...entries].flatMap(([key, entry]) => (entry.kind === 'timer' && entry.status === 'done' ? [{ key, timer: entry }] : []));
  if (done.length === 0) return null;

  return (
    <SafeAreaView pointerEvents="box-none" style={styles.layer} edges={['top', 'left', 'right']}>
      {done.map(({ key, timer }, i) => (
        <Finished key={key} entryKey={key} timer={timer} shown={i < MAX_SHOWN} />
      ))}
    </SafeAreaView>
  );
}

function Finished({ entryKey, timer, shown }: { entryKey: string; timer: Countdown & { status: 'done' }; shown: boolean }) {
  const theme = useTheme();
  const now = useNow('minute').getTime();

  useEffect(() => {
    const left = ringLeft(timer, Date.now());
    if (left <= 0) return;
    startRinging(entryKey, 'timer');
    const silence = setTimeout(() => stopRinging(entryKey), left);
    return () => {
      clearTimeout(silence);
      stopRinging(entryKey);
    };
  }, [entryKey, timer]);

  if (!shown) return null;
  const change = (to: (timer: Countdown) => Countdown) =>
    timers.update(entryKey, entry => (entry?.kind === 'timer' ? to(entry) : (entry ?? null)));
  const ended = endedText(timer.endedAt, now);

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.accent }]} accessibilityRole="alert">
      <View style={styles.texts}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {timer.name}
        </Text>
        <Text style={[styles.detail, { color: theme.muted }]} numberOfLines={1}>
          {`${ended} · ${lengthText(timer.length)}`}
        </Text>
      </View>
      <Pressable
        onPress={() => change(entry => addMinute(entry, Date.now()))}
        accessibilityRole="button"
        accessibilityLabel={`${timer.name}: one more minute`}
        style={({ pressed }) => [styles.button, { borderColor: theme.line }, pressed && styles.pressed]}>
        <Text style={[styles.buttonText, { color: theme.text }]}>+1 min</Text>
      </Pressable>
      <Pressable
        onPress={() => change(resetCountdown)}
        accessibilityRole="button"
        accessibilityLabel={`${timer.name}: stop`}
        style={({ pressed }) => [styles.button, { backgroundColor: theme.accent, borderColor: theme.accent }, pressed && styles.pressed]}>
        <Text style={[styles.buttonText, { color: theme.card }]}>Stop</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', gap: 8, padding: 12 },
  card: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderRadius: 14,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
  },
  texts: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '700' },
  detail: { fontSize: 13 },
  button: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
