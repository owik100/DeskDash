// The pairing QR code: one link the admin panel shows and the phone app reads (later also a browser client).
//   https://192.168.0.5:5268/app?pair=<long code>&fp=<fingerprint>&a=192.168.1.7:5268,10.0.0.3:5268&dev=5267
// The server's first address is the link itself; its other addresses in the network go in "a" (host:port, same
// scheme), so the phone can try each and keep the one that answers. "pair" is the long one-time code from
// POST /api/admin/pairing, which the phone exchanges for its token at POST /api/pair. "fp" is the SHA-256 of the
// server's certificate, which the phone pins: the QR code on the user's screen is what makes it trustworthy. "dev"
// (development only, Server:DevHttp) is the plain HTTP port the app in Expo Go connects to instead.
// One module for both ends: the panel writes the link with it (alias @protocol), the app reads it.

/** Where the link points: /app, the future browser client; the app only reads the link. */
export const PAIRING_PATH = '/app';

/** What the panel needs to write the link: from POST /api/admin/pairing. */
export interface PairingLinkCode {
  /** The long one-time code. */
  code: string;
  /** The certificate's SHA-256, 64 lowercase hex characters. */
  fingerprint: string;
  /** Development only: the plain HTTP port for the app in Expo Go. */
  devPort?: number;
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
}

/** The link for the QR code; null without an address (the server listens on this computer only). */
export function pairingLink(code: PairingLinkCode, servers: readonly string[]): string | null {
  const [first, ...rest] = servers.map(origin).filter((s): s is URL => s !== null);
  if (!first) return null;
  const others = rest.filter(s => s.protocol === first.protocol).map(s => s.host);
  const query = [`pair=${encodeURIComponent(code.code)}`, `fp=${encodeURIComponent(code.fingerprint)}`];
  if (others.length > 0) query.push(`a=${others.join(',')}`);
  if (code.devPort) query.push(`dev=${code.devPort}`);
  return `${first.origin}${PAIRING_PATH}?${query.join('&')}`;
}

/** Reads a scanned link; null when it is not a DeskDash pairing link. */
export function parsePairingLink(text: string): PairingLink | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }

  const code = url.searchParams.get('pair') ?? '';
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.pathname !== PAIRING_PATH || !/^[A-Za-z0-9]+$/.test(code)) {
    return null;
  }

  const fp = url.searchParams.get('fp');
  if (fp !== null && !/^[0-9a-f]{64}$/i.test(fp)) return null;
  const devText = url.searchParams.get('dev');
  const dev = devText === null ? undefined : Number(devText);
  if (dev !== undefined && !(Number.isInteger(dev) && dev >= 1 && dev <= 65535)) return null;

  const servers = [url.origin];
  for (const host of (url.searchParams.get('a') ?? '').split(',')) {
    const other = host.trim() ? origin(`${url.protocol}//${host.trim()}`) : null;
    if (other && !servers.includes(other.origin)) servers.push(other.origin);
  }

  const link: PairingLink = { code, servers };
  if (fp !== null) link.fingerprint = fp.toLowerCase();
  if (dev !== undefined) link.devPort = dev;
  return link;
}

/** The manual code grouped for reading: "K7QM4XPA9TRD" becomes "K7QM-4XPA-9TRD". */
export function formatManualCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

function origin(address: string): URL | null {
  try {
    const url = new URL(address);
    return url.protocol === 'http:' || url.protocol === 'https:' ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}
