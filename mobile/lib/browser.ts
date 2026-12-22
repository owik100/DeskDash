/**
 * Calls of the browser client to its server, with the paired browser's session cookie (credentials: "include").
 * The token itself is HttpOnly, so scripts never see it.
 */

export interface BrowserSessionInfo {
  deviceId: string;
  name: string;
  dashboardId?: string;
}

export type BrowserPairResult =
  | { ok: true; deviceId: string; name: string }
  | { ok: false; error: string; code?: string };

/** The origin this page came from: the DeskDash server of the browser client. */
export function browserOrigin(): string {
  return typeof window === 'undefined' ? '' : window.location.origin;
}

/**
 * True for the server's answer while Browser access is off in Settings (DeskHub): the browser stays paired and works
 * again once it is back on, so the client keeps trying.
 */
export function isBrowserAccessOff(error: string): boolean {
  return /browser access is turned off/i.test(error);
}

/** GET /api/devices/me with the session cookie; null when this browser is not paired (401) or browser access is off (404). */
export async function readBrowserSession(base: string = browserOrigin(), fetchImpl: typeof fetch = fetch): Promise<BrowserSessionInfo | null> {
  const response = await fetchImpl(`${base}/api/devices/me`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 401 || response.status === 404) return null;
  if (!response.ok) throw new Error(`The server answered HTTP ${response.status}.`);
  // GET /api/devices/me is DeviceInfoDto { id, name, dashboardId? }.
  const body = (await response.json()) as { id?: unknown; deviceId?: unknown; name?: unknown; dashboardId?: unknown };
  const deviceId = typeof body.id === 'string' ? body.id : typeof body.deviceId === 'string' ? body.deviceId : null;
  if (deviceId === null || typeof body.name !== 'string') return null;
  return { deviceId, name: body.name, ...(typeof body.dashboardId === 'string' ? { dashboardId: body.dashboardId } : {}) };
}

/** POST /api/pair/browser: exchanges the pairing code (long from the QR link, or the 12-character one) and name for the session cookie (set by the server). */
export async function pairBrowser(
  base: string,
  code: string,
  name: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BrowserPairResult> {
  try {
    const response = await fetchImpl(`${base}/api/pair/browser`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ code, name }),
    });
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.ok && typeof body?.deviceId === 'string' && typeof body?.name === 'string') {
      return { ok: true, deviceId: body.deviceId, name: body.name };
    }

    return {
      ok: false,
      error: typeof body?.error === 'string' ? body.error : `The server answered HTTP ${response.status}.`,
      ...(typeof body?.code === 'string' ? { code: body.code } : {}),
    };
  } catch (error) {
    return { ok: false, error: `The server does not answer (${error instanceof Error ? error.message : String(error)}).` };
  }
}

/** DELETE /api/devices/me with the session cookie; true when the browser was unpaired or already was not paired. */
export async function unpairBrowser(base: string = browserOrigin(), fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl(`${base}/api/devices/me`, { method: 'DELETE', credentials: 'include' });
    return response.ok || response.status === 401;
  } catch {
    return false;
  }
}
