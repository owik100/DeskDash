// Builds the web simulation (the public page that shows DeskDash in the browser, nothing installed) into
// artifacts/simulation, for GitHub Pages at https://owik100.github.io/DeskDash/:
//   /DeskDash/         the admin panel, answered by a simulated server in the browser (web/admin, mode simulation)
//   /DeskDash/phone/   the phone app in the demo on that server (mobile, EXPO_PUBLIC_SIMULATION=1)
//   /DeskDash/pair/    the page the panel's pairing QR code points to: a phone's camera opens it, and it opens the app
//                      (web/admin/pair, built with the panel)
// Run from anywhere: node scripts/build-simulation.mjs (after npm ci in web/admin and mobile).
import { spawnSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}artifacts/simulation`;

function run(command, cwd, env = {}) {
  console.log(`> ${command}  (in ${cwd})`);
  const result = spawnSync(command, { cwd: `${root}${cwd}`, stdio: 'inherit', shell: true, env: { ...process.env, ...env } });
  if (result.status !== 0) {
    console.error(`Failed: ${command}`);
    process.exit(result.status ?? 1);
  }
}

// The panel first: its build empties the folder.
run('npm run build:simulation', 'web/admin');
run('npx expo export --platform web --output-dir ../artifacts/simulation/phone', 'mobile', { EXPO_PUBLIC_SIMULATION: '1' });

// Pages has no fallback to the app's index.html: the editor's preview frame opens /DeskDash/phone/embed, which Pages
// serves from embed.html; any other unknown address gets the panel.
copyFileSync(`${out}/phone/index.html`, `${out}/phone/embed.html`);
copyFileSync(`${out}/index.html`, `${out}/404.html`);
// The app's files are in _expo, a folder Jekyll would leave out.
writeFileSync(`${out}/.nojekyll`, '');
console.log(`Built: ${out}`);
