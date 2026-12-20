// Builds the browser client (EXPO_PUBLIC_BROWSER=1) into the server's wwwroot/app, served at /app on the HTTPS port.
// Run from mobile: npm run build:app
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const result = spawnSync('npx expo export --platform web --output-dir ../src/DeskDash.Server/wwwroot/app', {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, EXPO_PUBLIC_BROWSER: '1' },
});
process.exit(result.status ?? 1);
