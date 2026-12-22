import { useEffect } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import { nextEnd, type TimerEntry } from '@/lib/timers/entries';
import { dismissPomodoro, pomodoroMessage, togglePomodoro, type Pomodoro } from '@/lib/timers/pomodoro';
import { addMinute, endedText, lengthText, resetCountdown, ringUntil, type Countdown } from '@/lib/timers/timers';
import { timers, useTimerEntries } from '@/lib/timers/use-timers';
import { startRinging, stopRinging } from '@/widgets/ringer';

/** What is said about one timer or pomodoro. */
interface Alert {
  key: string;
  title: string;
  detail: string;
  /** Rings until then; undefined: silent. */
  ringUntil: number | undefined;
  /** The last one is the main one, filled. */
  buttons: { text: string; label: string; onPress: () => void }[];
}

/** More alerts than this wait under the ones shown. */
const MAX_SHOWN = 3;

/**
 * Finishes the timers and the phases of a pomodoro and says so over every screen (mounted once in app/_layout.tsx): a
 * sound and a card with buttons, whatever page or screen is open. One wait to the next end, not a tick; when the app was closed or asleep
 * meanwhile, the timers past their end finish as soon as it is back, silent when that was long ago (ringUntil).
 */
export function TimerAlerts() {
  const entries = useTimerEntries();
  const now = useNow('minute').getTime();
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

  const alerts = [...entries].flatMap(([key, entry]) => alertOf(key, entry, now) ?? []);
  if (alerts.length === 0) return null;

  return (
    <SafeAreaView pointerEvents="box-none" style={styles.layer} edges={['top', 'left', 'right']}>
      {alerts.map((alert, i) => (
        <AlertCard key={alert.key} alert={alert} shown={i < MAX_SHOWN} />
      ))}
    </SafeAreaView>
  );
}

function alertOf(key: string, entry: TimerEntry, now: number): Alert | undefined {
  if (entry.kind === 'timer' && entry.status === 'done') {
    const change = (to: (timer: Countdown) => Countdown) =>
      timers.update(key, current => (current?.kind === 'timer' ? to(current) : (current ?? null)));
    return {
      key,
      title: entry.name,
      detail: `${endedText(entry.endedAt, now)} · ${lengthText(entry.length)}`,
      ringUntil: ringUntil(entry),
      buttons: [
        { text: '+1 min', label: `${entry.name}: one more minute`, onPress: () => change(timer => addMinute(timer, Date.now())) },
        { text: 'Stop', label: `${entry.name}: stop`, onPress: () => change(resetCountdown) },
      ],
    };
  }

  const message = entry.kind === 'pomodoro' ? pomodoroMessage(entry) : undefined;
  if (!message) return undefined;
  const change = (to: (pomodoro: Pomodoro) => Pomodoro | null) =>
    timers.update(key, current => (current?.kind === 'pomodoro' ? to(current) : (current ?? null)));
  const dismiss = () => change(dismissPomodoro);
  const { title, detail, start } = message;
  return {
    key,
    title,
    detail,
    ringUntil: message.ringUntil,
    buttons: start
      ? [
          { text: 'Later', label: `${title}: later`, onPress: dismiss },
          { text: 'Start', label: start, onPress: () => change(pomodoro => togglePomodoro(pomodoro, Date.now(), pomodoro.plan)) },
        ]
      : [{ text: 'OK', label: `${title}: OK`, onPress: dismiss }],
  };
}

function AlertCard({ alert, shown }: { alert: Alert; shown: boolean }) {
  const theme = useTheme();
  const { key, ringUntil: until } = alert;

  useEffect(() => {
    const left = until === undefined ? 0 : until - Date.now();
    if (left <= 0) return;
    startRinging(key, 'timer');
    const silence = setTimeout(() => stopRinging(key), left);
    return () => {
      clearTimeout(silence);
      stopRinging(key);
    };
  }, [key, until]);

  if (!shown) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.accent }]} accessibilityRole="alert">
      <View style={styles.texts}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {alert.title}
        </Text>
        <Text style={[styles.detail, { color: theme.muted }]} numberOfLines={2}>
          {alert.detail}
        </Text>
      </View>
      {alert.buttons.map(({ text, label, onPress }, i) => {
        const main = i === alert.buttons.length - 1;
        return (
          <Pressable
            key={text}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [
              styles.button,
              main ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.line },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.buttonText, { color: main ? theme.card : theme.text }]}>{text}</Text>
          </Pressable>
        );
      })}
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
