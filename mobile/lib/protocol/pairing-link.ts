// The pairing QR code: one link the admin panel shows and the phone app and browser both read.
//   https://owik100.github.io/DeskDash/pair/#pair=<long code>&fp=<fingerprint>&a=192.168.0.5:5268,10.0.0.3:5268&dev=5267&web=1
// It points to a page on GitHub Pages (web/admin/pair), so a phone's own camera opens a real page instead of the
// computer's certificate warning; the page opens the app with the same data (deskdash://pair?pair=…&fp=…&a=…) or,
// when "web=1" (Browser access is on), the browser client at https://<ip>:<port>/app#pair=…&fp=…. The data is after
// "#", which a browser never sends to any server. The app's own scanner reads the link without the internet. "pair" is
// the long one-time code from POST /api/admin/pairing, which either the phone (POST /api/pair) or the browser
// (POST /api/pair/browser) exchanges for its session. "fp" is the SHA-256 of the server's certificate, which the phone
// pins: the QR code on the user's screen is what makes it trustworthy. "a" lists the server's addresses (host:port,
// over https) for the phone to try in order. "dev" (development only, Server:DevHttp) is the plain HTTP port the app
// in Expo Go connects to instead. Links to the server's own page, https://<ip>:<port>/app?pair=…&fp=…&a=… (or the
// pairing data after "#"), and from before HTTPS (http://, six digits, no fingerprint) are read too.
// One module for every end: the panel writes the link with it (alias @protocol), the page and the app read it.

/** Where the QR code points: the page on GitHub Pages that opens the app. */
export const PAIR_PAGE = 'https://owik100.github.io/DeskDash/pair/';

/** The app's own link that the page opens: deskdash://pair?… (app.json "scheme", the app's /pair screen). */
export const APP_LINK = 'deskdash://pair';

/** The browser client's path on the server (src/DeskDash.Server/Hosting/BrowserApp.cs). */
export const PAIRING_PATH = '/app';

/** What the panel needs to write the link: from POST /api/admin/pairing. */
export interface PairingLinkCode {
  /** The long one-time code. */
  code: string;
  /** The certificate's SHA-256, 64 lowercase hex characters. */
  fingerprint: string;
  /** Development only: the plain HTTP port for the app in Expo Go. */
  devPort?: number;
  /** Browser access is on, so the pairing page also offers to open the browser client. */
  browser?: boolean;
}

export interface PairingLink {
  /** The one-time code: the long one (letters and digits); a link from a server before HTTPS has six digits. */
  code: string;
  /** Server addresses to try, in order, e.g. ["https://192.168.0.5:5268", "https://192.168.1.7:5268"]. */
  servers: string[];
  /** The certificate's SHA-256 to pin; undefined in a link from a server before HTTPS. */
  fingerprint?: string;
  /** Development only: the plain HTTP port for the app in Expo Go. */
  devPort?: number;
  /** Browser access is on: the pairing page offers "Open in this browser" too. */
  browser?: boolean;
}

/** The link for the QR code; null without an https address (the server listens on this computer only). */
export function pairingLink(code: PairingLinkCode, servers: readonly string[]): string | null {
  const hosts = servers
    .map(origin)
    .filter((s): s is URL => s !== null && s.protocol === 'https:')
    .map(s => s.host);
  if (hosts.length === 0) return null;
  return `${PAIR_PAGE}#${query({ code: code.code, fingerprint: code.fingerprint, devPort: code.devPort, browser: code.browser }, hosts)}`;
}

/** The app's link with the same data, for the GitHub page's "Open in DeskDash". */
export function appLink(link: PairingLink): string {
  return `${APP_LINK}?${query({ code: link.code, fingerprint: link.fingerprint, devPort: link.devPort }, link.servers.map(s => new URL(s).host))}`;
}

/**
 * The browser client's link with the same code and fingerprint, for the pairing page's "Open in this browser". The
 * data goes after "#", so it never reaches the server in a URL or a log; the browser reads it and posts the code at
 * /api/pair/browser.
 */
export function browserAppLink(link: PairingLink): string {
  const server = link.servers.find(s => s.startsWith('https://')) ?? link.servers[0];
  const parts = [`pair=${encodeURIComponent(link.code)}`];
  if (link.fingerprint) parts.push(`fp=${encodeURIComponent(link.fingerprint)}`);
  return `${new URL(server).origin}${PAIRING_PATH}#${parts.join('&')}`;
}

/** The app's id in Android (app.json android.package). */
export const ANDROID_PACKAGE = 'io.github.owik100.deskdash';

/** Where to get the app: the Android releases on GitHub. */
export const ANDROID_RELEASES = 'https://github.com/owik100/DeskDash/releases?q=Android&expanded=true';

/**
 * The app's link as Chrome on Android opens it: the app when it is installed, else the page to download it
 * (an intent: link, so a missing app doesn't end in an error).
 */
export function androidAppLink(link: PairingLink): string {
  const app = appLink(link).slice('deskdash://'.length);
  return `intent://${app}#Intent;scheme=deskdash;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(ANDROID_RELEASES)};end`;
}

/** Reads a scanned link (the GitHub page's, the app's own or the server's /app); null when it is not one of ours. */
export function parsePairingLink(text: string): PairingLink | null {
  const trimmed = text.trim();
  if (trimmed.startsWith(`${PAIR_PAGE}#`)) return fromParams(paramGetter(trimmed.slice(PAIR_PAGE.length + 1)), null);
  if (trimmed.startsWith(`${APP_LINK}?`)) return fromParams(paramGetter(trimmed.slice(APP_LINK.length + 1)), null);

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || (url.pathname !== PAIRING_PATH && url.pathname !== `${PAIRING_PATH}/`))
    return null;
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  if (/(^|&)pair=/.test(hash)) return fromParams(paramGetter(hash), url);
  return fromParams(name => url.searchParams.get(name), url);
}

/**
 * Reads the link's values from wherever they came: a link's query or "#", or the app's screen parameters when the
 * page opened it (deskdash://pair?…). With the server's own address (first) that one goes first and "a" has the
 * others in its scheme; without it all addresses are in "a", over https. Null when the values are not a link's.
 */
export function fromParams(get: (name: string) => string | null | undefined, first: URL | null): PairingLink | null {
  const code = get('pair') ?? '';
  if (!/^[A-Za-z0-9]+$/.test(code)) return null;

  const fp = get('fp') ?? null;
  if (fp !== null && !/^[0-9a-f]{64}$/i.test(fp)) return null;
  const devText = get('dev') ?? null;
  const dev = devText === null ? undefined : Number(devText);
  if (dev !== undefined && !(Number.isInteger(dev) && dev >= 1 && dev <= 65535)) return null;

  const scheme = first ? first.protocol : 'https:';
  const servers = first ? [first.origin] : [];
  for (const host of (get('a') ?? '').split(',')) {
    const other = host.trim() ? origin(`${scheme}//${host.trim()}`) : null;
    if (other && !servers.includes(other.origin)) servers.push(other.origin);
  }
  if (servers.length === 0) return null;

  const link: PairingLink = { code, servers };
  if (fp !== null) link.fingerprint = fp.toLowerCase();
  if (dev !== undefined) link.devPort = dev;
  if (get('web') === '1') link.browser = true;
  return link;
}

/** The manual code grouped for reading: "K7QM4XPA9TRD" becomes "K7QM-4XPA-9TRD". */
export function formatManualCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/** The manual code in its twelve slots, for the typing mask: "K7QM4" becomes "K7QM-4___-____". */
export function maskManualCode(code: string): string {
  let out = '';
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += i < code.length ? code[i] : '_';
  }
  return out;
}

function query(link: { code: string; fingerprint?: string; devPort?: number; browser?: boolean }, hosts: readonly string[]): string {
  const parts = [`pair=${encodeURIComponent(link.code)}`];
  if (link.fingerprint) parts.push(`fp=${encodeURIComponent(link.fingerprint)}`);
  parts.push(`a=${hosts.join(',')}`);
  if (link.devPort) parts.push(`dev=${link.devPort}`);
  if (link.browser) parts.push('web=1');
  return parts.join('&');
}

/** name=value pairs as after "?" or "#", decoded. */
function paramGetter(text: string): (name: string) => string | null {
  const values = new Map<string, string>();
  for (const part of text.split('&')) {
    const at = part.indexOf('=');
    if (at <= 0) continue;
    values.set(decode(part.slice(0, at)), decode(part.slice(at + 1)));
  }
  return name => values.get(name) ?? null;
}

/** As URLSearchParams decodes: "+" is a space, and a broken escape stays as it is. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

function origin(address: string): URL | null {
  try {
    const url = new URL(address);
    return url.protocol === 'http:' || url.protocol === 'https:' ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}
