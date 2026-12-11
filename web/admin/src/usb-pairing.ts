/**
 * Pairing over a USB cable (Android): which addresses go into the QR code, and what the pairing window says about
 * the cable while it gets ready. The server sets the cable up (adb reverse) once "Usb:AutoForward" is on; ticking
 * "I'm connecting with a USB cable" turns it on.
 */
import type { PairingCode, UsbDevice, UsbStatus } from './admin-types.ts';

/** Where the last choice of the pairing window is kept, so the next window starts with it. */
export const USB_CHOICE_KEY = 'deskdash.pairOverUsb';

export const PLATFORM_TOOLS_URL = 'https://developer.android.com/tools/releases/platform-tools';

/** The addresses the QR code carries: only the cable's (localhost), or the network ones. */
export function pairingAddresses(code: PairingCode, overUsb: boolean): string[] {
  return overUsb ? [code.usbAddress] : code.addresses;
}

export interface UsbSummary {
  /** ready: scan now; wait: it is getting there; problem: the user has something to do. */
  tone: 'ready' | 'wait' | 'problem';
  text: string;
  /** Where to get adb, when it is missing. */
  link?: { href: string; label: string };
}

/** One line on the cable for the pairing window, from the server's status (undefined while it loads). */
export function usbSummary(usb: UsbStatus | undefined): UsbSummary {
  if (!usb || usb.state === 'off') return { tone: 'wait', text: 'Turning on the USB connection…' };
  switch (usb.state) {
    case 'starting':
      return { tone: 'wait', text: 'Starting adb…' };
    case 'noAdb':
      return {
        tone: 'problem',
        text: 'adb was not found on this computer. Install Android SDK Platform-Tools, or set where adb is in Settings → Phones on USB.',
        link: { href: PLATFORM_TOOLS_URL, label: 'Get Platform-Tools' },
      };
    case 'error':
      return { tone: 'problem', text: usb.message ?? 'adb failed; trying again.' };
  }

  const ready = usb.devices.filter(d => d.forwarded);
  if (ready.length > 0) {
    return { tone: 'ready', text: `Ready: ${ready.map(d => d.serial).join(', ')} on the cable. Scan the code.` };
  }
  if (usb.devices.length === 0) {
    return { tone: 'wait', text: 'Plug in the device. It needs USB debugging on (Settings → Developer options).' };
  }
  const device = usb.devices[0];
  return { tone: device.state === 'device' && !device.error ? 'wait' : 'problem', text: usbDeviceText(device, usb.port) };
}

/** What one device on the cable needs, as adb sees it. */
export function usbDeviceText(device: UsbDevice, port: number): string {
  if (device.forwarded) return `Connected: the phone reaches the server at localhost:${port}.`;
  if (device.error) return `adb reverse failed: ${device.error} Unplug and plug in again to retry.`;
  switch (device.state) {
    case 'unauthorized':
      return 'Allow USB debugging on the phone: the prompt on its screen.';
    case 'offline':
      return 'Offline: unplug the cable and plug it in again.';
    case 'device':
      return 'Setting up…';
    default:
      return `adb says "${device.state}".`;
  }
}
