import type { Notice } from '@/lib/timers/notices';

/** What Android lets the app do; the user changes it in the system's settings at any time. */
export interface NoticeAccess {
  /** Whether its notifications are shown. */
  shown: boolean;
  /** Whether the system still asks the user itself; else only its settings help. */
  canAsk: boolean;
  /** Whether they come to the second ("Alarms & reminders"); else when the system finds it handy, up to an hour late. */
  exact: boolean;
}

export interface Notices {
  /** Undefined until it has been read. The same object until something changes. */
  access(): NoticeAccess | undefined;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  askShown(): Promise<void>;
  /** Opens the system's switch, and is done when the user is back. */
  askExact(): Promise<void>;
  sync(notices: readonly Notice[]): Promise<void>;
  /** Takes away those already shown. */
  clearShown(): Promise<void>;
}

/** Only in the Android app (notices-device.android.ts): a browser can't wake a closed page at a set time. */
export const notices: Notices | undefined = undefined as Notices | undefined;
