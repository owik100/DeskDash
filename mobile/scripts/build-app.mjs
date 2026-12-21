// Builds the browser client (EXPO_PUBLIC_BROWSER=1) into the server's wwwroot/app, served at /app on the HTTPS port.
// Run from mobile: npm run build:app
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = '../src/DeskDash.Server/wwwroot/app';
const result = spawnSync(`npx expo export --platform web --output-dir ${out}`, {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, EXPO_PUBLIC_BROWSER: '1' },
});
if (result.status !== 0) process.exit(result.status ?? 1);

// single output does not use app/+html.tsx, so the PWA and iPhone home-screen tags go into index.html here.
const indexPath = resolve(root, out, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(
  /<meta name="viewport" content="[^"]*" \/>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
);
const head = `
    <link rel="manifest" href="/app/manifest.json" />
    <meta name="theme-color" content="#171614" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="DeskDash" />
    <link rel="apple-touch-icon" href="/app/icons/apple-touch-icon.png" />`;
if (!html.includes('rel="manifest"')) html = html.replace('</head>', `${head}\n  </head>`);
writeFileSync(indexPath, html);
console.log(`Exported browser app with PWA tags: ${indexPath}`);
