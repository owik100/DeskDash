import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { noticesOf } from '@/lib/timers/notices';
import { notices, type Notices } from '@/lib/timers/notices-device';
import { timers, useNoticeAccess, useTimerEntries } from '@/lib/timers/use-timers';

const ASKED_KEY = 'deskdash.noticesAsked';

/**
 * Hands what is still to come to the system at every change, so it rings and reminds with the app in the background or
 * closed (mounted once in app/_layout.tsx, nothing on screen). It asks for the two permissions once, when the first timer
 * or pomodoro starts: then it is clear what they are for. Later: Settings → Notifications.
 */
export function TimerNotices() {
  return notices ? <Sync notices={notices} /> : null;
}

function Sync({ notices }: { notices: Notices }) {
  const entries = useTimerEntries();
  const access = useNoticeAccess();
  const [ready, setReady] = useState(false);
  const counting = [...entries.values()].some(e => (e.kind === 'timer' || e.kind === 'pomodoro') && e.status === 'running');

  useEffect(() => {
    // Before the saved timers are read there would be nothing to wait for, and those waiting would go.
    void timers.ready.then(() => setReady(true));
  }, []);

  useEffect(() => {
    const back = () => {
      notices.refresh().catch(error => console.warn('Could not read the notification permissions:', error));
      // The app says it itself now.
      notices.clearShown().catch(() => {});
    };
    back();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') back();
    });
    return () => sub.remove();
  }, [notices]);

  useEffect(() => {
    if (ready && access) void notices.sync(noticesOf(entries, Date.now()));
  }, [notices, ready, access, entries]);

  const known = access !== undefined;
  useEffect(() => {
    if (counting && known) askOnce(notices).catch(error => console.warn('Could not ask for the notifications:', error));
  }, [notices, counting, known]);

  return null;
}

async function askOnce(notices: Notices) {
  if ((await AsyncStorage.getItem(ASKED_KEY)) !== null) return;
  const before = notices.access();
  if (!before || (before.shown && before.exact)) return;
  await AsyncStorage.setItem(ASKED_KEY, 'true');
  if (!before.shown && before.canAsk) await notices.askShown();
  const { shown, exact } = notices.access() ?? before;
  if (!shown || exact) return;
  Alert.alert(
    'Ring on time?',
    'Android may hold a notification back for up to an hour to save the battery. Turn on "Alarms & reminders" for DeskDash, so timers ring on time with the app closed.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => void notices.askExact().catch(error => console.warn('Could not open the settings:', error)) },
    ],
  );
}
