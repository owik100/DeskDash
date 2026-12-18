// Exchanging a pairing code for the device's token (POST /api/pair). No React and no React Native here: tested
// under Node (pair.test.ts).

import { hmacSha256Hex } from './hmac.ts';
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

// ---- Over HTTPS: the computer's own certificate, pinned (modules/deskdash-tls). ----

/** The phone's pinning (modules/deskdash-tls on Android); the tests pass a fake. */
export interface PinningLike {
  /** The fingerprint of the certificate host:port shows, read without trusting it. */
  fingerprintOf(host: string, port: number): Promise<string>;
  /** Random bytes as lowercase hex. */
  randomHex(bytes: number): string;
  /** The fingerprints to trust from now on; anything else needs a public authority. */
  setPins(fingerprints: string[]): void;
}

/** A pairing that worked, with the fingerprint to keep pinned (none for plain HTTP in development). */
export type SecurePairOutcome = (Extract<PairOutcome, { ok: true }> & { fingerprint?: string }) | Extract<PairOutcome, { ok: false }>;

/** The letters and digits of the code typed by hand: no 0/O, 1/I or L, so none can be misread for another. */
const MANUAL_ALPHABET = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{12}$/;

/** The code as typed, as the server reads it: capitals, without spaces and hyphens ("k7qm-4xpa-9trd" → "K7QM4XPA9TRD"). */
export function normalizeManualCode(text: string): string {
  return text.toUpperCase().replace(/[\s-]/g, '');
}

/** True for twelve characters of the code's alphabet (after {@link normalizeManualCode}). */
export function isManualCode(code: string): boolean {
  return MANUAL_ALPHABET.test(code);
}

/** The first characters of a fingerprint, as the admin panel shows them: "AB12 CD34 EF56". */
export function checkCodeOf(fingerprint: string): string {
  return (fingerprint.slice(0, 12).toUpperCase().match(/.{1,4}/g) ?? []).join(' ');
}

export const PROOF_MISMATCH =
  "This computer could not prove it shows this code. Check the code you typed. If it's right, this isn't your computer's DeskDash, or someone in the network is in between: pairing stopped, and the code was not sent.";

/**
 * Pairing with the QR code's link: its fingerprint is pinned before the code goes out, so the code reaches only the
 * computer that shows it. In development (the app run from Metro and a server with Server:DevHttp) the link's "dev"
 * port is used instead, over plain HTTP. On failure the pins go back to what they were.
 */
export async function pairWithLink(
  link: { code: string; servers: string[]; fingerprint?: string; devPort?: number },
  name: string,
  pinning: PinningLike | null,
  pinned: readonly string[],
  development: boolean,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = PAIR_TIMEOUT_MS,
): Promise<SecurePairOutcome> {
  if (development && link.devPort) {
    return pair(link.servers.map(s => plainHttp(s, link.devPort!)), link.code, name, fetchImpl, timeoutMs);
  }
  if (!link.fingerprint) {
    return { ok: false, code: 'oldServer', error: 'This code comes from an older DeskDash on the computer. Update DeskDash there, then scan the new code.' };
  }
  if (!pinning) return { ok: false, code: 'noPinning', error: NO_PINNING };

  pinning.setPins([...pinned, link.fingerprint]);
  const outcome = await pair(link.servers, link.code, name, fetchImpl, timeoutMs);
  if (!outcome.ok) {
    pinning.setPins([...pinned]);
    return outcome;
  }
  return { ...outcome, fingerprint: link.fingerprint };
}

/**
 * Pairing with the code typed by hand. Nothing vouches for the certificate the address shows, so before the code goes
 * out the server proves it knows it: the app reads the certificate, pins it, sends a random nonce to
 * POST /api/pair/proof and checks the answer, HMAC-SHA256(code, nonce + fingerprint). A computer in between doesn't
 * know the code, and a proof it gets from the real server names the real certificate, not its own. Only then is
 * the code sent (POST /api/pair), over the pinned connection. In development an http:// address pairs as before.
 */
export async function pairByHand(
  server: string,
  typedCode: string,
  name: string,
  pinning: PinningLike | null,
  pinned: readonly string[],
  development: boolean,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = PAIR_TIMEOUT_MS,
): Promise<SecurePairOutcome> {
  const code = normalizeManualCode(typedCode);
  const url = new URL(server);
  if (url.protocol === 'http:') {
    if (development) return pair([server], code, name, fetchImpl, timeoutMs);
    return { ok: false, code: 'notHttps', error: 'Type the address the admin panel shows: it begins with https://.' };
  }
  if (!pinning) return { ok: false, code: 'noPinning', error: NO_PINNING };

  let fingerprint: string;
  try {
    fingerprint = (await pinning.fingerprintOf(url.hostname.replace(/^\[|\]$/g, ''), Number(url.port || 443))).toLowerCase();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, code: 'unreachable', error: `The computer could not be reached (${server}: ${reason}). ${unreachableHint([server])}` };
  }

  pinning.setPins([...pinned, fingerprint]);
  const nonce = pinning.randomHex(16);
  const proof = await ask(`${server}/api/pair/proof`, { nonce }, fetchImpl, timeoutMs);
  const proved = proof.ok && typeof proof.body?.proof === 'string' && proof.body.proof === hmacSha256Hex(code, nonce + fingerprint);
  if (!proved) {
    pinning.setPins([...pinned]);
    if (!proof.ok) return proof.outcome;
    return { ok: false, code: 'proofMismatch', error: PROOF_MISMATCH };
  }

  const outcome = await pair([server], code, name, fetchImpl, timeoutMs);
  if (!outcome.ok) {
    pinning.setPins([...pinned]);
    return outcome;
  }
  return { ...outcome, fingerprint };
}

/**
 * True when a saved pairing can't be used any more: it was made before DeskDash encrypted the connection (no
 * fingerprint), unless it is a development pairing over plain HTTP in a development build.
 */
export function needsNewPairing(pairing: { fingerprint?: string; server: string }, development: boolean): boolean {
  if (pairing.fingerprint) return false;
  return !(development && pairing.server.startsWith('http:'));
}

/**
 * The fingerprint the phone refused at the server's address, when it is not the pinned one: the computer has a new
 * certificate ("New certificate" in its settings), so this phone has to pair again. Null otherwise.
 */
export function changedCertificate(server: string, pinned: string | undefined, rejectedAt: (host: string, port: number) => string | null): string | null {
  if (!pinned) return null;
  let url: URL;
  try {
    url = new URL(server);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const rejected = rejectedAt(url.hostname.replace(/^\[|\]$/g, ''), Number(url.port || 443));
  return rejected && rejected.toLowerCase() !== pinned.toLowerCase() ? rejected : null;
}

const NO_PINNING =
  "This build of the app can't make the encrypted connection (Expo Go). Use the DeskDash app, or in development start the server with Server:DevHttp.";

function plainHttp(server: string, port: number): string {
  const url = new URL(server);
  return `http://${url.hostname}:${port}`;
}

type Asked = { ok: true; body: Record<string, unknown> | null } | { ok: false; outcome: Extract<PairOutcome, { ok: false }> };

async function ask(url: string, body: unknown, fetchImpl: FetchLike, timeoutMs: number): Promise<Asked> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: timeout.signal,
    });
    const answer = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.ok) return { ok: true, body: answer };
    return {
      ok: false,
      outcome: {
        ok: false,
        error: typeof answer?.error === 'string' ? answer.error : `The server answered HTTP ${response.status}.`,
        code: typeof answer?.code === 'string' ? answer.code : 'failed',
      },
    };
  } catch (error) {
    const reason = timeout.signal.aborted ? `no answer within ${timeoutMs / 1000} s` : error instanceof Error ? error.message : String(error);
    return { ok: false, outcome: { ok: false, code: 'unreachable', error: `The computer could not be reached (${reason}).` } };
  } finally {
    clearTimeout(timer);
  }
}
