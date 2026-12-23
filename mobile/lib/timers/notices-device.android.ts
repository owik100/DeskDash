import { isRunningInExpoGo } from 'expo';
import { Linking, Platform } from 'react-native';

import { createNoticeSync, type NoticeChannel } from '@/lib/timers/notices';
import type { NoticeAccess, Notices } from '@/lib/timers/notices-device';

/** The files of app.json's expo-notifications plugin: the timer's ring for 30 s, and one sound. */
const RING = 'timer_ring.mp3';
const ONCE = 'timer.wav';
const SOUNDS: Record<NoticeChannel, string | null> = { timer: RING, pomodoro: ONCE, silent: null };
const NAMES: Record<NoticeChannel, string> = { timer: 'Timer', pomodoro: 'Pomodoro', silent: 'Without sound' };

/** In Expo Go there are none: there expo-notifications throws as soon as it is imported. */
export const notices: Notices | undefined = isRunningInExpoGo() ? undefined : createNotices();

function createNotices(): Notices {
  // Not an import at the top: that would run in Expo Go too.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Notifications = require('expo-notifications') as typeof import('expo-notifications');

  // With the app on screen it says everything itself (components/timer-alerts.tsx).
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
  });

  let channels: Promise<unknown> | undefined;
  /** Android keeps a channel's sound as it was first made: another one needs another id. */
  const makeChannels = () =>
    (channels ??= Promise.all(
      (Object.keys(NAMES) as NoticeChannel[]).map(id =>
        Notifications.setNotificationChannelAsync(id, {
          name: NAMES[id],
          importance: Notifications.AndroidImportance.HIGH,
          sound: SOUNDS[id],
          // The timer rings with the phone silenced too, like an alarm clock and like the app itself; the others don't.
          audioAttributes: {
            usage: id === 'timer' ? Notifications.AndroidAudioUsage.ALARM : Notifications.AndroidAudioUsage.NOTIFICATION,
            contentType: Notifications.AndroidAudioContentType.SONIFICATION,
          },
        }),
      ),
    ).catch(error => {
      channels = undefined;
      throw error;
    }));

  const sync = createNoticeSync({
    async scheduled() {
      const waiting = await Notifications.getAllScheduledNotificationsAsync();
      return waiting.map(({ identifier, content }) => [identifier, String(content.data?.mark ?? '')] as const);
    },
    async schedule(notice, mark) {
      await makeChannels();
      await Notifications.scheduleNotificationAsync({
        identifier: notice.id,
        content: { title: notice.title, body: notice.body, sound: SOUNDS[notice.channel] ?? false, data: { mark } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: notice.at,
          channelId: notice.channel,
          // Waited for to the second: goes before the saving of the battery, like an alarm clock.
          delivery: 'alarmClock',
        },
      });
    },
    cancel: id => Notifications.cancelScheduledNotificationAsync(id),
  });

  let access: NoticeAccess | undefined;
  const listeners = new Set<() => void>();
  async function refresh() {
    const [shown, exact] = await Promise.all([Notifications.getPermissionsAsync(), Notifications.getExactAlarmPermissionsAsync()]);
    // Before Android 13 the system never asks: notifications are on until turned off in its settings.
    const next = { shown: shown.granted, canAsk: shown.canAskAgain && Number(Platform.Version) >= 33, exact: exact.granted };
    if (access && access.shown === next.shown && access.canAsk === next.canAsk && access.exact === next.exact) return;
    access = next;
    listeners.forEach(listener => listener());
  }

  return {
    access: () => access,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    async askShown() {
      await makeChannels();
      if (access?.canAsk) await Notifications.requestPermissionsAsync();
      else await Linking.openSettings();
      await refresh();
    },
    async askExact() {
      await Notifications.requestExactAlarmPermissionsAsync();
      await refresh();
    },
    sync: wanted => sync.sync(access?.shown ? wanted : [], access?.exact ?? false),
    clearShown: () => Notifications.dismissAllNotificationsAsync(),
  };
}
