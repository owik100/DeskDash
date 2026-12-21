/**
 * The pairing page on GitHub Pages (pair/index.html, built only for the web simulation): the panel's QR code points
 * here, so a phone's own camera opens a real page instead of the computer's certificate warning. It reads the data
 * after "#" (never sent to any server), shows the check code and opens the app with the same data
 * (deskdash://pair?…), which asks before it pairs.
 */
import { checkCodeOf } from '@protocol/pair';
import { ANDROID_RELEASES, PAIR_PAGE, androidAppLink, appLink, browserAppLink, parsePairingLink } from '@protocol/pairing-link';

function show() {
  const link = parsePairingLink(`${PAIR_PAGE}${location.hash}`);
  const element = (id: string) => document.getElementById(id)!;
  element('pairing').hidden = link === null;
  element('not-a-link').hidden = link !== null;
  if (!link) return;

  const android = /Android/i.test(navigator.userAgent);
  (element('open') as HTMLAnchorElement).href = android ? androidAppLink(link) : appLink(link);
  (element('download') as HTMLAnchorElement).href = ANDROID_RELEASES;
  element('check-code').textContent = link.fingerprint ? checkCodeOf(link.fingerprint) : '—';
  element('get-app').hidden = !android;
  element('android-only').hidden = android;
  const browser = link.browser ? browserAppLink(link) : null;
  element('browser-on').hidden = browser === null;
  element('browser-off').hidden = browser !== null;
  if (browser) (element('open-browser') as HTMLAnchorElement).href = browser;
}

addEventListener('hashchange', show);
show();
