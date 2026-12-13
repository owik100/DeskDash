// What the dashboard screen says when the dashboard could not be loaded. No React here: tested under Node
// (load-problem.test.ts).

export interface LoadProblem {
  title: string;
  detail: string;
}

/**
 * The dashboard screen's message when loading failed. unreachable: no answer at all (the PC is off, DeskDash is not
 * running, another network, a new IP, the cable); otherwise the server answered with an error, shown as it is.
 */
export function loadProblem(error: string, unreachable: boolean, serverUrl: string): LoadProblem {
  if (!unreachable) {
    return { title: 'Could not load the dashboard', detail: `${error}. Pull down or tap Try again.` };
  }

  const address = serverUrl.replace(/^https?:\/\//i, '');
  const detail = isLocal(serverUrl)
    ? 'Is DeskDash running on the PC, the cable plugged in and USB debugging allowed? The cable also has to be set up in the admin panel: Devices → Pair a device → "I\'m connecting with a USB cable".'
    : 'Is DeskDash running on the PC, and is this device on the same network? If the PC has a new address, change it here.';
  return { title: `Can't reach your PC at ${address}`, detail };
}

/**
 * The dashboard screen's message when the server refused this app for another reason than pairing: in practice the
 * app and DeskDash on the PC are too far apart in version. The server's message says which of the two to update;
 * coming back to the app connects again.
 */
export function refusalProblem(error: string): LoadProblem {
  const said = /[.!?]$/.test(error.trim()) ? error.trim() : `${error.trim()}.`;
  return { title: "This app and your PC don't fit together", detail: `${said} Then open the app again.` };
}

function isLocal(url: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
