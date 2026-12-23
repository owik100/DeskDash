/**
 * What the system says for the app while it is in the background or closed: every end of a timer and of a phase of a
 * pomodoro that is still to come, worked out ahead from the saved entries. Never a reminder: those come only with the app
 * on screen (user's decision 2026-12-23). No React and no device here: tested in notices.test.ts; the Android side is in notices-device.android.ts.
 */
import type { TimerEntry } from './entries.ts';
import { pomodoroMessage, settlePomodoro, type Pomodoro } from './pomodoro.ts';
import { lengthText } from './timers.ts';

/** Its sound, and its line in Android's settings of the app: a timer rings, a pomodoro makes one sound, or none does. */
export type NoticeChannel = 'timer' | 'pomodoro' | 'silent';

export interface Notice {
  /** The entry's key and its place among the notices of that entry. */
  id: string;
  at: number;
  title: string;
  body: string;
  channel: NoticeChannel;
}

export function noticesOf(entries: ReadonlyMap<string, TimerEntry>, now: number): Notice[] {
  return [...entries].flatMap(([key, entry]) =>
    ofEntry(entry)
      .filter(notice => notice.at > now)
      .map((notice, i) => ({ id: `${key}#${i}`, ...notice })),
  );
}

function ofEntry(entry: TimerEntry): Omit<Notice, 'id'>[] {
  switch (entry.kind) {
    case 'timer':
      if (entry.status !== 'running') return [];
      return [{ at: entry.endsAt, title: entry.name, body: `Time's up · ${lengthText(entry.total)}`, channel: entry.sound ? 'timer' : 'silent' }];
    case 'pomodoro':
      return ofPomodoro(entry);
    case 'reminder':
    case 'stopwatch':
      return [];
  }
}

/** The end of the phase, and with "Go on by itself" of all the ones after it. */
function ofPomodoro(entry: Pomodoro): Omit<Notice, 'id'>[] {
  const notices: Omit<Notice, 'id'>[] = [];
  let at = entry;
  while (at.status === 'running') {
    const end = at.endsAt;
    at = settlePomodoro(at, end);
    const message = pomodoroMessage(at);
    if (message) notices.push({ at: end, title: message.title, body: message.detail, channel: entry.plan.sound ? 'pomodoro' : 'silent' });
  }
  return notices;
}

/** What the device can do with them. */
export interface NoticeDevice {
  /** Those waiting on the device, also from before the app was closed: the id and the mark given at `schedule`. */
  scheduled(): Promise<Iterable<readonly [id: string, mark: string]>>;
  /** Puts it in the place of the one with the same id. */
  schedule(notice: Notice, mark: string): Promise<void>;
  cancel(id: string): Promise<void>;
}

/**
 * Keeps the ones waiting on the device the same as those wanted, changing only what differs; one round after another, the
 * last wish wins. `exact`: whether the device lets the app be on time; when that changes, all are given to it again.
 */
export function createNoticeSync(device: NoticeDevice) {
  let wanted = new Map<string, { notice: Notice; mark: string }>();
  let known: Map<string, string> | undefined;
  let open = false;
  let running: Promise<void> | undefined;

  async function round() {
    known ??= new Map(await device.scheduled());
    while (open) {
      open = false;
      for (const id of [...known.keys()]) {
        if (wanted.has(id)) continue;
        await device.cancel(id);
        known.delete(id);
      }
      for (const [id, { notice, mark }] of wanted) {
        if (known.get(id) === mark) continue;
        await device.schedule(notice, mark);
        known.set(id, mark);
      }
    }
  }

  function start(): Promise<void> {
    running ??= round()
      .catch(error => {
        console.warn('Could not schedule the notifications:', error);
        // What the device has now is unknown: read again at the next change.
        known = undefined;
      })
      .then(() => {
        running = undefined;
        if (open) return start();
      });
    return running;
  }

  return {
    sync(notices: readonly Notice[], exact: boolean): Promise<void> {
      wanted = new Map(notices.map(notice => [notice.id, { notice, mark: JSON.stringify([notice.at, notice.title, notice.body, notice.channel, exact]) }]));
      open = true;
      return start();
    },
  };
}
