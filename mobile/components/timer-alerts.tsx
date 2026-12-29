import { router } from 'expo-router';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ring } from '@/components/charts/ring';
import { Hourglass, Picture } from '@/components/picture';
import { Tomato } from '@/components/tomato';
import type { ThemeTokens } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme-preference';
import type { SessionAlert } from '@/lib/ai-sessions/session-alerts';
import { limitAlertText, type LimitAlert } from '@/lib/plan-limits/limit-alerts';
import { nextEnd, type TimerEntry } from '@/lib/timers/entries';
import { notices } from '@/lib/timers/notices-device';
import { saidByWidget } from '@/lib/timers/on-screen';
import { dismissPomodoro, pomodoroMessage, togglePomodoro, type Pomodoro } from '@/lib/timers/pomodoro';
import { dismissReminder, doneReminder, laterReminder, reminderLook, reminderMessage, type Reminder } from '@/lib/timers/reminder';
import { ALERT_PICTURE, alertHasPicture } from '@/lib/timers/time-card';
import { addMinute, countdownText, endedText, lengthText, resetCountdown, ringUntil, type Countdown } from '@/lib/timers/timers';
import { onDashboard, timers, useOnDashboard, useOnScreen, useTicker, useTimerEntries } from '@/lib/timers/use-timers';
import { limitAlerts } from '@/widgets/limit-watch';
import { startRinging, stopRinging } from '@/widgets/ringer';
import { sessionAlerts } from '@/widgets/session-watch';
import { TimeFill } from '@/widgets/time-parts';

/** What is said about one timer, pomodoro, reminder, limit of an AI plan or session of an AI program. */
interface Alert {
  key: string;
  /** The widget it is about, when that is not the key. */
  widget?: string;
  /** The frame, when it is not the accent. */
  color?: string;
  title: string;
  detail: string;
  /** Shown where the text keeps enough room. */
  picture?: ReactNode;
  /** Counts down in big digits, with the part left as a tint over the card. */
  countdown?: { endsAt: number; total: number };
  /** Rings until then; undefined: silent. */
  ringUntil: number | undefined;
  /** The last one is the main one, filled. */
  buttons: { text: string; label: string; onPress: () => void }[];
}

/** More alerts than this wait under the ones shown. */
const MAX_SHOWN = 3;
const MAX_WIDTH = 480;
const OUTER = 12;
const GAP = 8;
const BORDER = 2;
const EDGES = { left: 14, right: 10 };

/**
 * Finishes the timers and the phases of a pomodoro, brings the reminders, and says so over every screen (mounted once in app/_layout.tsx): a
 * sound and a card with buttons, whatever page or screen is open; only the sound for a timer or a pomodoro whose widget is
 * on the open page and says it itself (saidByWidget). A tap on the card opens the page of its widget. One wait to the next end, not a tick; when the app was closed or asleep
 * meanwhile, the timers past their end finish as soon as it is back, silent when that was long ago (ringUntil), and the
 * reminders go on where they stood: their time runs only with the app on screen. In the same place it says when a limit
 * of an AI plan has reached a level (lib/plan-limits/limit-alerts.ts), and when a session of an AI program waits or is
 * done (lib/ai-sessions/session-alerts.ts). `first`: above them all, a question to answer (components/agent-asks.tsx).
 */
export function TimerAlerts({ first }: { first?: ReactNode }) {
  const entries = useTimerEntries();
  const here = useOnScreen();
  const reachable = useOnDashboard();
  const theme = useTheme();
  const limits = useSyncExternalStore(limitAlerts.subscribe, limitAlerts.alerts, limitAlerts.alerts);
  const sessions = useSyncExternalStore(sessionAlerts.subscribe, sessionAlerts.alerts, sessionAlerts.alerts);
  const now = useNow('minute').getTime();
  const next = nextEnd(entries.values());

  useEffect(() => {
    if (next === undefined) return;
    // A little after the end: a wait may be a moment short, and an early look would find nothing.
    const timer = setTimeout(() => {
      // In the background the system says it (components/timer-notices.tsx): the app would only ring over it.
      if (AppState.currentState === 'active' || !notices?.access()?.shown) timers.settle(Date.now());
    }, Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [next]);

  useEffect(() => {
    const back = () => {
      timers.back(Date.now());
      timers.settle(Date.now());
    };
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') back();
      else timers.leave(Date.now());
    });
    // Just opened: the saved ones stand since it was last on screen.
    void timers.ready.then(() => {
      if (AppState.currentState === 'active') back();
    });
    return () => sub.remove();
  }, []);

  const alerts = [
    ...[...entries].flatMap(([key, entry]) => alertOf(key, entry, now) ?? []),
    ...[...limits].map(([key, alert]) => limitAlertOf(key, alert, now, theme)),
    ...[...sessions].filter(([, { until }]) => until === undefined || until > now).map(([key, alert]) => sessionAlertOf(key, alert, theme)),
  ];
  if (alerts.length === 0 && !first) return null;
  const said = (key: string) => {
    const entry = entries.get(key);
    return entry !== undefined && saidByWidget(key, entry, here);
  };
  const shown = alerts.filter(({ key }) => !said(key)).slice(0, MAX_SHOWN);
  const canOpen = (ref: string) => reachable.has(ref) && !here.has(ref);

  return (
    <SafeAreaView pointerEvents="box-none" style={styles.layer} edges={['top', 'left', 'right']}>
      {first}
      {alerts.map(alert => (
        // One not shown still rings.
        <AlertCard
          key={alert.key}
          alert={alert}
          shown={shown.includes(alert)}
          onOpen={canOpen(alert.widget ?? alert.key) ? () => openPage(alert.widget ?? alert.key) : undefined}
        />
      ))}
    </SafeAreaView>
  );
}

/** The page with this widget, from any screen: those over the dashboard close. */
function openPage(key: string) {
  onDashboard.open(key);
  if (router.canGoBack()) router.dismissTo('/');
}

function limitAlertOf(key: string, alert: LimitAlert, now: number, theme: ThemeTokens): Alert {
  const { title, detail } = limitAlertText(alert, now);
  const color = alert.level === 'critical' ? theme.critical : theme.warning;
  return {
    key,
    widget: alert.ref,
    color,
    title,
    detail,
    ringUntil: alert.ringUntil,
    picture: <Ring size={ALERT_PICTURE} fraction={alert.used / 100} color={color} track={theme.track} glow={0} stroke={5} />,
    buttons: [{ text: 'OK', label: `${title}: OK`, onPress: () => limitAlerts.dismiss(key) }],
  };
}

function sessionAlertOf(session: string, { ref, state, title, detail, ringUntil }: SessionAlert, theme: ThemeTokens): Alert {
  return {
    key: `session/${session}`,
    widget: ref,
    color: state === 'waiting' ? theme.warning : undefined,
    title,
    detail,
    ringUntil,
    buttons: [{ text: 'OK', label: `${title}: OK`, onPress: () => sessionAlerts.dismiss(session) }],
  };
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
      picture: entry.art !== false && <Hourglass size={ALERT_PICTURE} part={0} running={false} />,
      buttons: [
        { text: '+1 min', label: `${entry.name}: one more minute`, onPress: () => change(timer => addMinute(timer, Date.now())) },
        { text: 'Stop', label: `${entry.name}: stop`, onPress: () => change(resetCountdown) },
      ],
    };
  }

  if (entry.kind === 'reminder') {
    const message = reminderMessage(entry, now);
    if (!message) return undefined;
    const change = (to: (reminder: Reminder, now: number) => Reminder) =>
      timers.update(key, current => (current?.kind === 'reminder' ? to(current, Date.now()) : (current ?? null)));
    const { title, detail, step } = message;
    const later = { text: 'Later', label: `${title}: in ten minutes`, onPress: () => change(laterReminder) };
    const done = { text: 'Done', label: `${title}: done`, onPress: () => change(doneReminder) };
    const ok = { text: 'OK', label: `${title}: OK`, onPress: () => change(dismissReminder) };
    return {
      key,
      title,
      detail,
      ringUntil: message.ringUntil,
      countdown: entry.status === 'running' ? { endsAt: entry.endsAt, total: entry.total } : undefined,
      picture: entry.plan.picture !== '' && <Picture name={entry.plan.picture} size={ALERT_PICTURE} part={reminderLook(entry.plan, entry, now).part} />,
      buttons: step === 'finished' ? [ok] : [later, done],
    };
  }

  if (entry.kind !== 'pomodoro') return undefined;
  const message = pomodoroMessage(entry);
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
    // As on the card: it rests when a break comes.
    picture: entry.plan.art !== false && <Tomato size={ALERT_PICTURE} resting={entry.phase !== 'focus'} />,
    buttons: start
      ? [
          { text: 'Later', label: `${title}: later`, onPress: dismiss },
          { text: 'Start', label: start, onPress: () => change(pomodoro => togglePomodoro(pomodoro, Date.now(), pomodoro.plan)) },
        ]
      : [{ text: 'OK', label: `${title}: OK`, onPress: dismiss }],
  };
}

/** `onOpen`: undefined when the page is open already, or belongs to a dashboard that is not loaded. */
function AlertCard({ alert, shown, onOpen }: { alert: Alert; shown: boolean; onOpen?: () => void }) {
  const theme = useTheme();
  const { key, ringUntil: until, countdown } = alert;
  const width = Math.min(MAX_WIDTH, useWindowDimensions().width - 2 * OUTER) - 2 * BORDER - EDGES.left - EDGES.right;
  const now = useTicker(countdown !== undefined, 1000, countdown?.endsAt ?? 0);
  const left = countdown ? Math.min(countdown.total, Math.max(0, countdown.endsAt - now)) : 0;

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
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: alert.color ?? theme.accent }]} accessibilityRole="alert">
      {countdown && (
        <View pointerEvents="none" style={styles.fill}>
          <TimeFill part={left / countdown.total} color={theme.accent} />
        </View>
      )}
      <Pressable
        onPress={onOpen}
        disabled={!onOpen}
        hitSlop={10}
        accessibilityRole={onOpen && 'button'}
        accessibilityHint={onOpen && 'Opens its page'}
        style={({ pressed }) => [styles.said, pressed && styles.pressed]}>
        {alertHasPicture(width, alert.buttons.map(b => b.text), GAP) && alert.picture}
        <View style={styles.texts}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {alert.title}
          </Text>
          {countdown ? (
            <Text style={[styles.countdown, { color: theme.accent }]} numberOfLines={1}>
              {countdownText(left)}
            </Text>
          ) : (
            <Text style={[styles.detail, { color: theme.muted }]} numberOfLines={2}>
              {alert.detail}
            </Text>
          )}
        </View>
      </Pressable>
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
  layer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', gap: GAP, padding: OUTER },
  card: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    borderWidth: BORDER,
    borderRadius: 14,
    overflow: 'hidden',
    paddingVertical: 10,
    paddingLeft: EDGES.left,
    paddingRight: EDGES.right,
  },
  /** Everything but the buttons: as high as the card, so it is easy to tap. */
  said: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: GAP },
  texts: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '700' },
  detail: { fontSize: 13 },
  countdown: { fontSize: 32, lineHeight: 38, fontWeight: '700', fontVariant: ['tabular-nums'] },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  button: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
