// The pairing QR code: one link the admin panel shows and the phone app reads (later also a browser client).
//   http://192.168.0.5:5267/app?pair=123456&a=192.168.1.7:5267,10.0.0.3:5267
// The server's first address is the link itself; its other addresses in the network go in "a" (host:port, same
// scheme), so the phone can try each and keep the one that answers. "pair" is the one-time code from
// POST /api/admin/pairing, which the phone exchanges for its token at POST /api/pair.

/** Where the link points: /app, the future browser client; the app only reads the link. */
export const PAIRING_PATH = '/app';

export interface PairingLink {
  /** The one-time code, e.g. "123456". */
  code: string;
  /** Server addresses to try, in order, e.g. ["http://192.168.0.5:5267", "http://192.168.1.7:5267"]. */
  servers: string[];
}

/** The link for the QR code; null without an address (the server listens on this computer only). */
export function pairingLink(code: string, servers: readonly string[]): string | null {
  const [first, ...rest] = servers.map(origin).filter((s): s is URL => s !== null);
  if (!first) return null;
  const others = rest.filter(s => s.protocol === first.protocol).map(s => s.host);
  return `${first.origin}${PAIRING_PATH}?pair=${encodeURIComponent(code)}${others.length > 0 ? `&a=${others.join(',')}` : ''}`;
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
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.pathname !== PAIRING_PATH || !/^\d+$/.test(code)) {
    return null;
  }

  const servers = [url.origin];
  for (const host of (url.searchParams.get('a') ?? '').split(',')) {
    const other = host.trim() ? origin(`${url.protocol}//${host.trim()}`) : null;
    if (other && !servers.includes(other.origin)) servers.push(other.origin);
  }
  return { code, servers };
}

function origin(address: string): URL | null {
  try {
    const url = new URL(address);
    return url.protocol === 'http:' || url.protocol === 'https:' ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}
