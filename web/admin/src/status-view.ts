/**
 * What the Status page shows, worked out without the browser (tested in status-view.test.ts): the steps of the first
 * setup, the line under a live value, how a device is connected.
 */

/** Where the Android app is downloaded: the newest release's .apk. */
/**
 * Where the app for Android is downloaded: the releases found by "Android" (DeskDash for Android x.y.z, tag
 * android-v…). Not releases/latest: DeskDash for Windows has releases of its own, and the newest may be one of those.
 */
export const DOWNLOAD_URL = 'https://github.com/owik100/DeskDash/releases?q=Android&expanded=true';

export type SetupStepId = 'server' | 'install' | 'pair' | 'cpuTemperature';

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  optional?: boolean;
}

/**
 * The first setup, each step done by what the server reports: the server answers (it is running), a device is paired
 * (so it has the app, too), the CPU temperature is read. Two steps can also be ticked by a click, as the server can't
 * see them: the app installed (before any pairing), the CPU temperature skipped.
 */
export function setupSteps(state: {
  pairedDevices: number;
  cpuTemperature: 'available' | 'needsSetup' | 'unsupported' | undefined;
  cpuTemperatureSkipped: boolean;
  appInstalled: boolean;
}): SetupStep[] {
  const paired = state.pairedDevices > 0;
  return [
    { id: 'server', done: true },
    { id: 'install', done: paired || state.appInstalled },
    { id: 'pair', done: paired },
    // Nothing to set up where the system can't give it at all.
    { id: 'cpuTemperature', done: state.cpuTemperature !== 'needsSetup' || state.cpuTemperatureSkipped, optional: true },
  ];
}

/** The step to work on now: the first one not done. */
export function currentStep(steps: readonly SetupStep[]): SetupStep | undefined {
  return steps.find(step => !step.done);
}

/**
 * How a device is connected, for Status and Devices alike: a cable reaches the server through adb reverse, so it comes
 * from this computer's own address; any other address is the network (the address itself is in a tooltip).
 */
export function connectedBy(address: string | undefined): 'USB cable' | 'Wi-Fi' | undefined {
  if (!address) return undefined;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost'].includes(address) ? 'USB cable' : 'Wi-Fi';
}

/** The protocol versions the server takes, for the Server card: "protocol 1", or "protocol 1–2" for a range. */
export function protocolText(min: number, max: number): string {
  return min === max ? `protocol ${max}` : `protocol ${min}–${max}`;
}

/** What a connected device runs: "App 0.1.0 · protocol 1", or "protocol 1" when its app gives no version. */
export function appText(app: string | undefined, protocol: number | undefined): string | undefined {
  if (protocol === undefined) return undefined;
  return [app && `App ${app}`, `protocol ${protocol}`].filter(Boolean).join(' · ');
}

/** "19.5 of 32 GB": memory in use and in all, from bytes. */
export function memoryText(used: unknown, total: unknown): string | undefined {
  if (typeof used !== 'number' || typeof total !== 'number' || total <= 0) return undefined;
  const gb = (bytes: number) => {
    const value = bytes / 1024 ** 3;
    return value >= 10 ? value.toFixed(0) : value.toFixed(1);
  };
  return `${gb(used)} of ${gb(total)} GB`;
}

/**
 * The line of a small chart: "x,y" points in a box of the given size, oldest at the left. The scale follows the
 * readings, but spans at least minSpan, so a steady value is a calm line and not noise blown up to full height.
 */
export function sparkline(values: readonly number[], width: number, height: number, minSpan = 20): string {
  if (values.length === 0) return '';
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < minSpan) {
    const middle = (high + low) / 2;
    low = middle - minSpan / 2;
    high = middle + minSpan / 2;
  }
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const pad = 2;
  return values
    .map((value, i) => {
      const x = values.length > 1 ? i * step : width;
      const y = pad + (1 - (value - low) / (high - low)) * (height - pad * 2);
      return `${round(x)},${round(y)}`;
    })
    .join(' ');
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
