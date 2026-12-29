// Builds the public pages into artifacts/simulation, for GitHub Pages at https://owik100.github.io/DeskDash/:
//   /DeskDash/             what DeskDash is and how to install it: plain HTML that search engines read (web/site)
//   /DeskDash/demo/        the web simulation (DeskDash in the browser, nothing installed): the admin panel, answered
//                          by a simulated server in the browser (web/admin, mode simulation)
//   /DeskDash/demo/phone/  the phone app in the demo on that server (mobile, EXPO_PUBLIC_SIMULATION=1)
//   /DeskDash/pair/        the page the panel's pairing QR code points to: a phone's camera opens it, and it opens the
//                          app (web/admin/pair, built with the panel). Released versions point here: it can't move.
// Run from anywhere: node scripts/build-simulation.mjs (after npm ci in web/admin and mobile).
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}artifacts/simulation`;
const demo = `${out}/demo`;

function run(command, cwd, env = {}) {
  console.log(`> ${command}  (in ${cwd})`);
  const result = spawnSync(command, { cwd: `${root}${cwd}`, stdio: 'inherit', shell: true, env: { ...process.env, ...env } });
  if (result.status !== 0) {
    console.error(`Failed: ${command}`);
    process.exit(result.status ?? 1);
  }
}

rmSync(out, { recursive: true, force: true });
// The panel first: its build empties the demo's folder.
run('npm run build:simulation', 'web/admin');
run('npx expo export --platform web --output-dir ../artifacts/simulation/demo/phone', 'mobile', { EXPO_PUBLIC_SIMULATION: '1' });

renameSync(`${demo}/pair`, `${out}/pair`);

// The phone is a part of the demo, not a page to find by itself.
const phone = readFileSync(`${demo}/phone/index.html`, 'utf8');
if (!phone.includes('<head>')) throw new Error('The phone app has no <head> to put noindex in.');
writeFileSync(`${demo}/phone/index.html`, phone.replace('<head>', '<head><meta name="robots" content="noindex" />'));
// Pages has no fallback to the app's index.html: the editor's preview frame opens /DeskDash/demo/phone/embed, which
// Pages serves from embed.html.
copyFileSync(`${demo}/phone/index.html`, `${demo}/phone/embed.html`);

// The project's page, with the pictures of the README.
cpSync(`${root}web/site`, out, { recursive: true });
for (const picture of ['desk.jpg', 'dashboard.png', 'editor.png']) copyFileSync(`${root}.github/readme/${picture}`, `${out}/${picture}`);
copyFileSync(`${root}web/admin/public/favicon.svg`, `${out}/favicon.svg`);
// The app's files are in _expo, a folder Jekyll would leave out.
writeFileSync(`${out}/.nojekyll`, '');
console.log(`Built: ${out}`);
