// Exchanging a pairing code for the device's token (POST /api/pair). No React and no React Native here: tested
// under Node (pair.test.ts).

import type { PairResult } from './types';

/** How long one address gets to answer before the next one is tried. */
export const PAIR_TIMEOUT_MS = 5000;

export type PairOutcome =
  | { ok: true; server: string; deviceId: string; name: string; token: string }
  /** code: "noCode", "wrongCode", "tooManyTries" from the server, "unreachable" when no address answered. */
  | { ok: false; error: string; code: string };

/** The part of fetch this uses; the tests pass a fake. */
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * Tries the server's addresses in order (the QR code may carry several: Wi-Fi, Ethernet), localhost first: on a USB
 * cable (adb reverse) it is the way to the computer, and without the cable the phone refuses it at once, so it costs
 * no wait. The first one that answers decides: it pairs, or it says why not (a wrong or expired code is the same on
 * every address). Only an address that doesn't answer at all is skipped.
 */
export async function pair(
  servers: readonly string[],
  code: string,
  name: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = PAIR_TIMEOUT_MS,
): Promise<PairOutcome> {
  const failures: string[] = [];
  for (const server of localFirst(servers)) {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${server}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim(), name }),
        signal: timeout.signal,
      });
      const body = (await response.json().catch(() => null)) as Partial<PairResult> & { error?: unknown; code?: unknown } | null;
      if (response.ok && body && typeof body.token === 'string' && typeof body.deviceId === 'string') {
        return { ok: true, server, deviceId: body.deviceId, name: typeof body.name === 'string' ? body.name : name, token: body.token };
      }
      return {
        ok: false,
        error: typeof body?.error === 'string' ? body.error : `The server answered HTTP ${response.status}.`,
        code: typeof body?.code === 'string' ? body.code : 'failed',
      };
    } catch (error) {
      failures.push(`${server}: ${timeout.signal.aborted ? `no answer within ${timeoutMs / 1000} s` : error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    error: servers.length === 0 ? 'No server address.' : `The computer could not be reached (${failures.join('; ')}). ${unreachableHint(servers)}`,
    code: 'unreachable',
  };
}

/**
 * What to check when no address answered. localhost means a USB cable (adb reverse): nothing answers there unless the
 * server sets the cable up, and only on its own port.
 */
export function unreachableHint(servers: readonly string[]): string {
  const usb = 'On a USB cable: tick "I\'m connecting with a USB cable" in the admin panel\'s Pair a device window, allow USB debugging on this device, and use localhost with the server\'s port.';
  const lan = 'Is this device on the same network as the computer?';
  if (servers.every(isLocal)) return usb;
  return servers.some(isLocal) ? `${lan} ${usb}` : lan;
}

function isLocal(server: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(server).hostname);
  } catch {
    return false;
  }
}

/** localhost and 127.0.0.1 first, the rest in their order. */
export function localFirst(servers: readonly string[]): string[] {
  return [...servers.filter(isLocal), ...servers.filter(s => !isLocal(s))];
}

/**
 * The device unpairs itself on the server (DELETE /api/devices/me): its token stops working and it leaves the admin
 * panel's list. "removed" also when the server no longer knew it (already unpaired there); "unreachable" when the
 * server could not be asked, so the device is still listed there.
 */
export async function unpairSelf(
  server: string,
  token: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = PAIR_TIMEOUT_MS,
): Promise<'removed' | 'unreachable'> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${server}/api/devices/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: timeout.signal,
    });
    return response.ok || response.status === 401 ? 'removed' : 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True for the server's answer to a device that is not (or no longer) paired: Hello refused, or HTTP 401 with
 * code "notPaired". The server's message says "not paired".
 */
export function isNotPaired(error: string): boolean {
  return /not paired/i.test(error);
}
